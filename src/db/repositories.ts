import { count, eq, sql } from 'drizzle-orm';
import {
  ensureActiveSqlDb,
  getSqlConnectionMeta,
  isSqlConfigured,
  isSqlSocketReady,
} from './index.ts';
import type { SqlConnectionMeta } from './index.ts';
import { attendanceAlerts, hifzGoals, students, users } from './schema.ts';

export class SqlUnavailableError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'SqlUnavailableError';
    this.code = code;
  }
}

interface PgLikeError {
  message?: string;
  code?: string;
  detail?: string;
  cause?: unknown;
  errors?: unknown[];
}

export function unwrapPgError(err: unknown): { message: string; code?: string; detail?: string } {
  const messages: string[] = [];
  let code: string | undefined;
  let detail: string | undefined;

  const visit = (node: unknown, depth: number) => {
    if (!node || depth > 8) return;
    if (typeof node === 'string') {
      if (node.trim()) messages.push(node.trim());
      return;
    }
    if (typeof node !== 'object') return;

    const e = node as PgLikeError;
    if (!code && typeof e.code === 'string' && e.code.trim()) {
      code = e.code.trim();
    }
    if (!detail && typeof e.detail === 'string' && e.detail.trim()) {
      detail = e.detail.trim();
    }
    if (typeof e.message === 'string' && e.message.trim()) {
      messages.push(e.message.trim());
    }
    if (e.cause) {
      visit(e.cause, depth + 1);
    }
    if (Array.isArray(e.errors)) {
      for (const child of e.errors) {
        visit(child, depth + 1);
      }
    }
  };

  visit(err, 0);

  // Prefer the deepest/most specific message (e.g., ENOENT/ECONNREFUSED/PG detail) over Drizzle's outer "Failed query:" wrapper
  const specific = [...messages].reverse().find((m) => !m.startsWith('Failed query:'));
  const message = specific || messages[messages.length - 1] || String(err);

  return { message, code, detail };
}

const TRANSIENT_PG_CODES = new Set([
  'ENOENT',
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  '57P01',
  '57P02',
  '57P03',
  '08001',
  '08003',
  '08004',
  '08006',
]);

export function isTransientPgError(err: unknown): boolean {
  const { message, code } = unwrapPgError(err);
  if (code && TRANSIENT_PG_CODES.has(code)) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes('connection terminated') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('econnreset') ||
    lower.includes('econnrefused') ||
    lower.includes('enoent') ||
    lower.includes('socket') ||
    lower.includes('starting up') ||
    lower.includes('cannot connect') ||
    lower.includes('connection error')
  );
}

async function waitForSocketIfStarting(): Promise<void> {
  if (!isSqlConfigured() || isSqlSocketReady()) return;
  for (let i = 0; i < 3; i += 1) {
    await new Promise((r) => setTimeout(r, 500));
    if (isSqlSocketReady()) return;
  }
}

async function withPgRetry<T>(fn: (db: ReturnType<typeof ensureActiveSqlDb>) => Promise<T>): Promise<T> {
  await waitForSocketIfStarting();
  const delaysMs = [500, 1000, 2000];
  let lastErr: unknown;
  for (let attempt = 0; attempt <= delaysMs.length; attempt += 1) {
    try {
      const db = ensureActiveSqlDb();
      return await fn(db);
    } catch (err) {
      lastErr = err;
      if (!isTransientPgError(err) || attempt === delaysMs.length) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, delaysMs[attempt]));
    }
  }
  throw lastErr;
}

function wrapPgError(context: string, err: unknown): never {
  const info = unwrapPgError(err);
  if (isTransientPgError(err)) {
    console.warn(`PostgreSQL Notice [${context}]: ${info.code || 'UNAVAILABLE'} - ${info.message}`);
    throw new SqlUnavailableError(`${context}: ${info.message}`, info.code);
  }
  console.error(
    `PostgreSQL Error [${context}]: ${info.code || 'SQL_ERR'} - ${info.message}${
      info.detail ? ` | ${info.detail}` : ''
    }`
  );
  throw new Error(`${context}: ${info.message}`);
}

export async function upsertSqlUser(params: {
  firebaseUid: string;
  email: string;
  displayName: string;
  role: string;
  preferredLanguage: string;
}) {
  if (!isSqlConfigured()) return null;
  try {
    return await withPgRetry(async (db) => {
      const [row] = await db
        .insert(users)
        .values({
          firebaseUid: params.firebaseUid,
          email: params.email,
          displayName: params.displayName,
          role: params.role,
          preferredLanguage: params.preferredLanguage,
          active: true,
        })
        .onConflictDoUpdate({
          target: users.firebaseUid,
          set: {
            email: params.email,
            displayName: params.displayName,
            preferredLanguage: params.preferredLanguage,
            updatedAt: new Date(),
          },
        })
        .returning();
      return row;
    });
  } catch (err) {
    wrapPgError('Failed to synchronize user profile', err);
  }
}

export async function getSqlUserByUid(firebaseUid: string) {
  if (!isSqlConfigured()) return null;
  try {
    return await withPgRetry(async (db) => {
      const rows = await db
        .select()
        .from(users)
        .where(eq(users.firebaseUid, firebaseUid))
        .limit(1);
      return rows[0] || null;
    });
  } catch (err) {
    wrapPgError('Failed to fetch user profile', err);
  }
}

export async function recordSqlAttendanceAlert(params: {
  alertKey: string;
  studentFirestoreId: string;
  studentName: string;
  halaqahId: string;
  streakDates: string;
  alertDate: string;
  createdByUid: string;
}) {
  if (!isSqlConfigured()) return null;
  try {
    return await withPgRetry(async (db) => {
      const [row] = await db
        .insert(attendanceAlerts)
        .values({
          alertKey: params.alertKey,
          studentFirestoreId: params.studentFirestoreId,
          studentName: params.studentName,
          halaqahId: params.halaqahId,
          streakDates: params.streakDates,
          alertDate: params.alertDate,
          acknowledged: false,
          createdByUid: params.createdByUid,
        })
        .onConflictDoNothing({ target: attendanceAlerts.alertKey })
        .returning();
      return row || null;
    });
  } catch (err) {
    wrapPgError('Failed to record consecutive absence alert', err);
  }
}

export async function upsertSqlHifzGoal(params: {
  firestoreId: string;
  studentFirestoreId: string;
  goalDate: string;
  targetSurah: string;
  targetAyahFrom: number;
  targetAyahTo: number;
  status: string;
}) {
  if (!isSqlConfigured()) return null;
  try {
    return await withPgRetry(async (db) => {
      const [row] = await db
        .insert(hifzGoals)
        .values({
          firestoreId: params.firestoreId,
          studentFirestoreId: params.studentFirestoreId,
          goalDate: params.goalDate,
          targetSurah: params.targetSurah,
          targetAyahFrom: params.targetAyahFrom,
          targetAyahTo: params.targetAyahTo,
          status: params.status,
        })
        .onConflictDoUpdate({
          target: hifzGoals.firestoreId,
          set: {
            targetSurah: params.targetSurah,
            targetAyahFrom: params.targetAyahFrom,
            targetAyahTo: params.targetAyahTo,
            status: params.status,
            updatedAt: new Date(),
          },
        })
        .returning();
      return row;
    });
  } catch (err) {
    wrapPgError('Failed to save daily Hifz goal', err);
  }
}

export async function getSqlSummaryCounts() {
  if (!isSqlConfigured()) {
    return { configured: false, usersCount: 0, studentsCount: 0, alertsCount: 0, goalsCount: 0 };
  }
  try {
    return await withPgRetry(async (db) => {
      const [u] = await db.select({ value: count() }).from(users);
      const [s] = await db.select({ value: count() }).from(students);
      const [a] = await db.select({ value: count() }).from(attendanceAlerts);
      const [g] = await db.select({ value: count() }).from(hifzGoals);
      return {
        configured: true,
        usersCount: Number(u?.value || 0),
        studentsCount: Number(s?.value || 0),
        alertsCount: Number(a?.value || 0),
        goalsCount: Number(g?.value || 0),
      };
    });
  } catch (err) {
    wrapPgError('Failed to query relational summary counts', err);
  }
}

export interface SqlHealthReport {
  configured: boolean;
  status: 'connected' | 'unavailable' | 'unconfigured';
  meta: SqlConnectionMeta;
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

export async function probeSqlHealth(): Promise<SqlHealthReport> {
  const checkedAt = new Date().toISOString();
  const meta = getSqlConnectionMeta();
  const emptyCounts = { usersCount: 0, studentsCount: 0, alertsCount: 0, goalsCount: 0 };

  if (!meta.configured) {
    return {
      configured: false,
      status: 'unconfigured',
      meta,
      latencyMs: null,
      counts: emptyCounts,
      checkedAt,
      notice: 'Cloud SQL environment variables are not configured.',
    };
  }

  const startedAt = Date.now();
  try {
    const db = ensureActiveSqlDb();
    await db.execute(sql`SELECT 1`);
    const [u] = await db.select({ value: count() }).from(users);
    const [s] = await db.select({ value: count() }).from(students);
    const [a] = await db.select({ value: count() }).from(attendanceAlerts);
    const [g] = await db.select({ value: count() }).from(hifzGoals);
    return {
      configured: true,
      status: 'connected',
      meta: getSqlConnectionMeta(),
      latencyMs: Math.max(1, Date.now() - startedAt),
      counts: {
        usersCount: Number(u?.value || 0),
        studentsCount: Number(s?.value || 0),
        alertsCount: Number(a?.value || 0),
        goalsCount: Number(g?.value || 0),
      },
      checkedAt,
    };
  } catch (err) {
    const info = unwrapPgError(err);
    return {
      configured: true,
      status: 'unavailable',
      meta: getSqlConnectionMeta(),
      latencyMs: Math.max(1, Date.now() - startedAt),
      counts: emptyCounts,
      checkedAt,
      notice: `${info.code ? `${info.code}: ` : ''}${info.message}`,
    };
  }
}

