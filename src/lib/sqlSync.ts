import { firebaseAuth } from './firebase.ts';
import type { MarkazLanguage, UserProfile } from '../shared/types.ts';

export type SqlSyncJobKind = 'profile' | 'attendance_alert' | 'hifz_goal';

export interface SqlSyncPendingItem {
  jobKey: string;
  kind: SqlSyncJobKind;
  endpoint: string;
  label: string;
  attempt: number;
  maxAttempts: number;
  nextRetryAt: string | null;
  lastError: string;
  status: 'queued' | 'retrying' | 'failed';
  updatedAt: string;
}

export interface SqlSyncSnapshot {
  status: 'idle' | 'syncing' | 'healthy' | 'retrying' | 'error';
  lastSyncAt: string | null;
  lastError: string | null;
  totalSucceeded: number;
  pendingCount: number;
  pendingItems: SqlSyncPendingItem[];
}

export interface SqlHealthResponse {
  configured: boolean;
  status: 'connected' | 'unavailable' | 'unconfigured';
  meta: {
    configured: boolean;
    hostType: 'unix_socket' | 'tcp' | 'unconfigured';
    socketReady: boolean;
    configuredPort: number;
    resolvedPort: number;
    portAdjusted: boolean;
    databaseName: string;
  };
  latencyMs: number | null;
  counts: {
    usersCount: number;
    studentsCount: number;
    alertsCount: number;
    goalsCount: number;
  };
  checkedAt: string;
  notice?: string;
}

interface QueuedSyncJob {
  jobKey: string;
  kind: SqlSyncJobKind;
  endpoint: string;
  label: string;
  payload: Record<string, unknown>;
  attempt: number;
  maxAttempts: number;
  nextRetryAt: string | null;
  lastError: string;
  status: 'queued' | 'retrying' | 'failed';
  updatedAt: string;
  timerId?: ReturnType<typeof setTimeout>;
}

const DEFAULT_BASE_DELAY_MS = 1200;
const DEFAULT_MAX_DELAY_MS = 32000;
const DEFAULT_MAX_ATTEMPTS = 6;

export function computeBackoffDelayMs(
  attempt: number,
  baseDelayMs = DEFAULT_BASE_DELAY_MS,
  maxDelayMs = DEFAULT_MAX_DELAY_MS,
  jitterFactor = Math.random()
): number {
  const safeAttempt = Math.max(0, Math.floor(attempt));
  const raw = Math.min(maxDelayMs, baseDelayMs * 2 ** safeAttempt);
  const jitter = Math.round(raw * 0.2 * Math.min(1, Math.max(0, jitterFactor)));
  return Math.min(maxDelayMs, raw + jitter);
}

function isTransientHttpStatus(status: number): boolean {
  return status === 202 || status === 408 || status === 429 || status >= 500;
}

async function defaultGetBearerHeaders(): Promise<Record<string, string> | null> {
  const user = firebaseAuth.currentUser;
  if (!user) return null;
  try {
    const idToken = await user.getIdToken();
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    };
  } catch {
    return null;
  }
}

export interface SqlSyncManagerOptions {
  baseDelayMs?: number;
  maxDelayMs?: number;
  maxAttempts?: number;
  fetchFn?: typeof fetch;
  getHeaders?: () => Promise<Record<string, string> | null>;
}

export class SqlSyncQueueManager {
  private readonly jobs = new Map<string, QueuedSyncJob>();
  private readonly listeners = new Set<(snap: SqlSyncSnapshot) => void>();
  private inFlightCount = 0;
  private lastSyncAt: string | null = null;
  private lastError: string | null = null;
  private totalSucceeded = 0;

  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly maxAttempts: number;
  private readonly fetchFn: typeof fetch;
  private readonly getHeaders: () => Promise<Record<string, string> | null>;

  constructor(options: SqlSyncManagerOptions = {}) {
    this.baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
    this.maxDelayMs = options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
    this.maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    this.fetchFn = options.fetchFn ?? ((...args) => fetch(...args));
    this.getHeaders = options.getHeaders ?? defaultGetBearerHeaders;

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('online', () => {
        void this.retryPending();
      });
    }
  }

  getSnapshot(): SqlSyncSnapshot {
    const pendingItems: SqlSyncPendingItem[] = Array.from(this.jobs.values())
      .map((j) => ({
        jobKey: j.jobKey,
        kind: j.kind,
        endpoint: j.endpoint,
        label: j.label,
        attempt: j.attempt,
        maxAttempts: j.maxAttempts,
        nextRetryAt: j.nextRetryAt,
        lastError: j.lastError,
        status: j.status,
        updatedAt: j.updatedAt,
      }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    const hasFailed = pendingItems.some((item) => item.status === 'failed');
    const hasRetrying = pendingItems.some((item) => item.status !== 'failed');

    let status: SqlSyncSnapshot['status'] = 'idle';
    if (this.inFlightCount > 0) status = 'syncing';
    else if (hasFailed) status = 'error';
    else if (hasRetrying) status = 'retrying';
    else if (this.lastSyncAt) status = 'healthy';

    return {
      status,
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError,
      totalSucceeded: this.totalSucceeded,
      pendingCount: pendingItems.length,
      pendingItems,
    };
  }

  subscribe(listener: (snap: SqlSyncSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.getSnapshot());
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    const snap = this.getSnapshot();
    this.listeners.forEach((cb) => cb(snap));
  }

  private clearTimer(job: QueuedSyncJob) {
    if (job.timerId !== undefined) {
      clearTimeout(job.timerId);
      job.timerId = undefined;
    }
  }

  async enqueue(params: {
    jobKey: string;
    kind: SqlSyncJobKind;
    endpoint: string;
    label: string;
    payload: Record<string, unknown>;
  }): Promise<boolean> {
    const existing = this.jobs.get(params.jobKey);
    if (existing) {
      this.clearTimer(existing);
    }
    const job: QueuedSyncJob = {
      jobKey: params.jobKey,
      kind: params.kind,
      endpoint: params.endpoint,
      label: params.label,
      payload: params.payload,
      attempt: 0,
      maxAttempts: this.maxAttempts,
      nextRetryAt: null,
      lastError: '',
      status: 'queued',
      updatedAt: new Date().toISOString(),
    };
    this.jobs.set(params.jobKey, job);
    this.emit();
    return await this.executeJob(job.jobKey);
  }

  private async executeJob(jobKey: string): Promise<boolean> {
    const job = this.jobs.get(jobKey);
    if (!job) return false;
    this.clearTimer(job);

    const headers = await this.getHeaders();
    if (!headers) {
      // User is not authenticated yet; keep cleanly out of failed state
      this.jobs.delete(jobKey);
      this.emit();
      return false;
    }

    this.inFlightCount += 1;
    job.status = 'retrying';
    job.updatedAt = new Date().toISOString();
    this.emit();

    try {
      const res = await this.fetchFn(job.endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(job.payload),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        deferred?: boolean;
        message?: string;
        error?: string;
      };

      const isDeferred202 = res.status === 202 || body.deferred === true;
      if (res.ok && !isDeferred202) {
        this.jobs.delete(jobKey);
        this.totalSucceeded += 1;
        this.lastSyncAt = new Date().toISOString();
        if (this.jobs.size === 0) {
          this.lastError = null;
        }
        return true;
      }

      const reason =
        body.message ||
        body.error ||
        (isDeferred202 ? 'SQL service deferred sync (transient).' : `HTTP ${res.status}`);

      if (isDeferred202 || isTransientHttpStatus(res.status)) {
        this.scheduleRetry(job, reason);
      } else {
        // Permanent 4xx error — do not loop infinitely
        job.status = 'failed';
        job.nextRetryAt = null;
        job.lastError = reason;
        job.updatedAt = new Date().toISOString();
        this.lastError = reason;
      }
      return false;
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Network error during SQL sync';
      this.scheduleRetry(job, reason);
      return false;
    } finally {
      this.inFlightCount = Math.max(0, this.inFlightCount - 1);
      this.emit();
    }
  }

  private scheduleRetry(job: QueuedSyncJob, reason: string) {
    job.attempt += 1;
    job.lastError = reason;
    job.updatedAt = new Date().toISOString();
    this.lastError = reason;

    if (job.attempt >= job.maxAttempts) {
      job.status = 'failed';
      job.nextRetryAt = null;
      return;
    }

    const delayMs = computeBackoffDelayMs(job.attempt - 1, this.baseDelayMs, this.maxDelayMs);
    job.status = 'queued';
    job.nextRetryAt = new Date(Date.now() + delayMs).toISOString();
    job.timerId = setTimeout(() => {
      void this.executeJob(job.jobKey);
    }, delayMs);
  }

  async retryPending(): Promise<void> {
    const keys = Array.from(this.jobs.keys());
    for (const key of keys) {
      const job = this.jobs.get(key);
      if (!job) continue;
      if (job.status === 'failed') {
        job.attempt = 0;
        job.status = 'queued';
      }
      await this.executeJob(key);
    }
  }

  clearFailed(): void {
    for (const [key, job] of this.jobs.entries()) {
      if (job.status === 'failed') {
        this.clearTimer(job);
        this.jobs.delete(key);
      }
    }
    if (this.jobs.size === 0) {
      this.lastError = null;
    }
    this.emit();
  }

  dispose(): void {
    for (const job of this.jobs.values()) {
      this.clearTimer(job);
    }
    this.jobs.clear();
  }
}

export const defaultSqlSyncManager = new SqlSyncQueueManager();

export function getSqlSyncSnapshot(): SqlSyncSnapshot {
  return defaultSqlSyncManager.getSnapshot();
}

export function subscribeSqlSyncSnapshot(
  listener: (snap: SqlSyncSnapshot) => void
): () => void {
  return defaultSqlSyncManager.subscribe(listener);
}

export async function retryPendingSqlSyncs(): Promise<void> {
  await defaultSqlSyncManager.retryPending();
}

export function clearFailedSqlSyncs(): void {
  defaultSqlSyncManager.clearFailed();
}

export async function fetchSqlHealthStatus(): Promise<SqlHealthResponse | null> {
  const headers = await defaultGetBearerHeaders();
  if (!headers) return null;
  try {
    const res = await fetch('/api/v1/sql/health', { headers });
    if (!res.ok) return null;
    const json = (await res.json()) as { ok?: boolean; health?: SqlHealthResponse };
    return json.health || null;
  } catch {
    return null;
  }
}

export async function syncProfileToSql(profile: UserProfile): Promise<void> {
  await defaultSqlSyncManager.enqueue({
    jobKey: `profile:${profile.uid}`,
    kind: 'profile',
    endpoint: '/api/v1/sql/users/sync',
    label: `User Profile (${profile.email || profile.displayName})`,
    payload: {
      displayName: profile.displayName,
      preferredLanguage: profile.preferredLanguage,
    },
  });
}

export async function syncAttendanceAlertToSql(params: {
  alertKey: string;
  studentFirestoreId: string;
  studentName: string;
  halaqahId: string;
  streakDates: string;
  alertDate: string;
}): Promise<void> {
  await defaultSqlSyncManager.enqueue({
    jobKey: `alert:${params.alertKey}`,
    kind: 'attendance_alert',
    endpoint: '/api/v1/sql/attendance-alerts',
    label: `Absence Alert (${params.studentName} · ${params.alertDate})`,
    payload: params,
  });
}

export async function syncHifzGoalToSql(params: {
  firestoreId: string;
  studentFirestoreId: string;
  halaqahId?: string;
  goalDate: string;
  targetSurah: string;
  targetAyahFrom: number;
  targetAyahTo: number;
  status: string;
  language?: MarkazLanguage;
}): Promise<void> {
  await defaultSqlSyncManager.enqueue({
    jobKey: `goal:${params.firestoreId}`,
    kind: 'hifz_goal',
    endpoint: '/api/v1/sql/hifz-goals',
    label: `Daily Hifz Goal (${params.targetSurah} · ${params.goalDate})`,
    payload: params,
  });
}
