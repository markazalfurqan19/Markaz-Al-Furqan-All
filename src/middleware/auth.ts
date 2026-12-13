import type { NextFunction, Request, Response } from 'express';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import { adminAuth, adminDb } from '../lib/firebase-admin.ts';
import type { UserRole } from '../shared/types.ts';

const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'markazalfurqan19@gmail.com';

const VALID_ROLES = new Set<UserRole>([
  'super_admin',
  'director',
  'registrar',
  'muallim',
  'examiner',
  'accountant',
  'sponsorship_officer',
  'librarian',
  'guardian',
  'auditor',
  'student',
  'support_operator',
]);

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  name?: string;
  emailVerified?: boolean;
  role?: UserRole;
  active?: boolean;
  assignedHalaqahIds?: string[];
  linkedStudentIds?: string[];
  idToken?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

interface CachedAccessEntry {
  role: UserRole;
  active: boolean;
  assignedHalaqahIds: string[];
  linkedStudentIds: string[];
  expiresAt: number;
}

const accessCache = new Map<string, CachedAccessEntry>();
const ACCESS_CACHE_TTL_MS = 30_000;

export function logSecurityEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  details: Record<string, unknown> = {}
): void {
  const safeDetails: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(details)) {
    const lk = k.toLowerCase();
    if (
      lk.includes('token') ||
      lk.includes('password') ||
      lk.includes('secret') ||
      lk.includes('authorization') ||
      lk.includes('cookie')
    ) {
      safeDetails[k] = '[REDACTED]';
      continue;
    }
    if (typeof v === 'string') {
      safeDetails[k] = v
        .replace(/\b(?:\+?251|0)?9\d{8}\b/g, '[PHONE-MASKED]')
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL-MASKED]');
    } else {
      safeDetails[k] = v;
    }
  }
  const payload = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...safeDetails,
  });
  if (level === 'error') {
    console.error(payload);
  } else if (level === 'warn') {
    console.warn(payload);
  } else {
    console.info(payload);
  }
}

function normalizeRole(raw: unknown, fallback: UserRole = 'guardian'): UserRole {
  return typeof raw === 'string' && VALID_ROLES.has(raw as UserRole)
    ? (raw as UserRole)
    : fallback;
}

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function parseFirestoreRestStringArray(field: unknown): string[] {
  if (!field || typeof field !== 'object') return [];
  const values = (field as { arrayValue?: { values?: Array<{ stringValue?: string }> } }).arrayValue
    ?.values;
  if (!Array.isArray(values)) return [];
  return values
    .map((v) => v?.stringValue)
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0);
}

async function fetchUserAccessRecord(
  uid: string,
  email: string | undefined,
  idToken: string
): Promise<CachedAccessEntry> {
  const now = Date.now();
  const cached = accessCache.get(uid);
  if (cached && cached.expiresAt > now) {
    return cached;
  }

  const isBootstrapAdmin = (email || '').toLowerCase() === BOOTSTRAP_SUPER_ADMIN_EMAIL;
  const fallbackEntry: CachedAccessEntry = {
    role: isBootstrapAdmin ? 'super_admin' : 'guardian',
    active: true,
    assignedHalaqahIds: [],
    linkedStudentIds: [],
    expiresAt: now + ACCESS_CACHE_TTL_MS,
  };

  // 1. Prefer Admin SDK when runtime service credentials are available
  try {
    const snap = await adminDb.collection('users').doc(uid).get();
    if (snap.exists) {
      const data = snap.data() || {};
      const entry: CachedAccessEntry = {
        role: normalizeRole(data.role, fallbackEntry.role),
        active: data.active !== false,
        assignedHalaqahIds: normalizeStringArray(data.assignedHalaqahIds),
        linkedStudentIds: normalizeStringArray(data.linkedStudentIds),
        expiresAt: now + ACCESS_CACHE_TTL_MS,
      };
      accessCache.set(uid, entry);
      return entry;
    }
    accessCache.set(uid, fallbackEntry);
    return fallbackEntry;
  } catch {
    // Fall through to user-scoped Firestore REST lookup using the verified Firebase ID token
  }

  // 2. User-scoped Firestore REST lookup (enforced by firestore.rules users/{uid} read rule)
  try {
    const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
    const projectId = encodeURIComponent(firebaseConfig.projectId);
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/users/${encodeURIComponent(uid)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (res.ok) {
      const docJson = (await res.json()) as {
        fields?: Record<string, { stringValue?: string; booleanValue?: boolean; arrayValue?: unknown }>;
      };
      const fields = docJson.fields || {};
      const entry: CachedAccessEntry = {
        role: normalizeRole(fields.role?.stringValue, fallbackEntry.role),
        active: fields.active?.booleanValue !== false,
        assignedHalaqahIds: parseFirestoreRestStringArray(fields.assignedHalaqahIds),
        linkedStudentIds: parseFirestoreRestStringArray(fields.linkedStudentIds),
        expiresAt: now + ACCESS_CACHE_TTL_MS,
      };
      accessCache.set(uid, entry);
      return entry;
    }
  } catch {
    // Keep least-privilege fallback if Firestore REST is unreachable
  }

  accessCache.set(uid, fallbackEntry);
  return fallbackEntry;
}

export async function lookupStudentHalaqahId(
  studentId: string,
  idToken?: string
): Promise<string | null> {
  if (!studentId.trim()) return null;
  try {
    const snap = await adminDb.collection('students').doc(studentId).get();
    if (snap.exists) {
      const hId = snap.data()?.halaqahId;
      return typeof hId === 'string' ? hId : null;
    }
  } catch {
    // Fall back to user-scoped REST lookup when Admin SDK credentials are unavailable
  }
  if (!idToken) return null;
  try {
    const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
    const projectId = encodeURIComponent(firebaseConfig.projectId);
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${dbId}/documents/students/${encodeURIComponent(studentId)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (res.ok) {
      const docJson = (await res.json()) as {
        fields?: Record<string, { stringValue?: string }>;
      };
      return docJson.fields?.halaqahId?.stringValue || null;
    }
  } catch {
    return null;
  }
  return null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing or malformed Bearer token' });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Unauthorized: Empty Bearer token' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (decoded.email && decoded.email_verified === false) {
      logSecurityEvent('warn', 'auth_unverified_email_blocked', { uid: decoded.uid });
      res.status(403).json({ error: 'Forbidden: Verified email address is required' });
      return;
    }

    const access = await fetchUserAccessRecord(decoded.uid, decoded.email, token);
    if (!access.active) {
      logSecurityEvent('warn', 'auth_inactive_account_blocked', { uid: decoded.uid });
      res.status(403).json({ error: 'Forbidden: User account is deactivated' });
      return;
    }

    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      name: decoded.name,
      emailVerified: decoded.email_verified,
      role: access.role,
      active: access.active,
      assignedHalaqahIds: access.assignedHalaqahIds,
      linkedStudentIds: access.linkedStudentIds,
      idToken: token,
    };
    next();
  } catch (err) {
    logSecurityEvent('warn', 'auth_token_verification_failed', {
      path: req.path,
      error: err instanceof Error ? err.message : 'Invalid token',
    });
    res.status(401).json({ error: 'Unauthorized: Invalid or expired authentication token' });
  }
}

export function resolveEffectiveUserRole(user?: AuthenticatedUser): UserRole {
  if (user?.role && VALID_ROLES.has(user.role)) return user.role;
  if ((user?.email || '').toLowerCase() === BOOTSTRAP_SUPER_ADMIN_EMAIL) {
    return 'super_admin';
  }
  return 'guardian';
}

export function requireRoles(allowedRoles: UserRole[]) {
  const allowedSet = new Set<UserRole>(allowedRoles);
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user?.uid) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    if (req.user.active === false) {
      res.status(403).json({ error: 'Forbidden: Account is deactivated' });
      return;
    }
    const effectiveRole = resolveEffectiveUserRole(req.user);
    if (!allowedSet.has(effectiveRole)) {
      logSecurityEvent('warn', 'rbac_forbidden', {
        uid: req.user.uid,
        role: effectiveRole,
        path: req.path,
      });
      res.status(403).json({
        error: `Forbidden: Role "${effectiveRole}" does not have permission for this operation.`,
      });
      return;
    }
    next();
  };
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}) {
  const buckets = new Map<string, number[]>();
  const { windowMs, maxRequests, keyPrefix } = options;

  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const identity = req.user?.uid || req.ip || 'anonymous';
    const key = `${keyPrefix}:${identity}`;
    const existing = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);

    if (existing.length >= maxRequests) {
      const oldest = existing[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      logSecurityEvent('warn', 'rate_limit_exceeded', {
        keyPrefix,
        uid: req.user?.uid || 'anonymous',
        path: req.path,
      });
      res.status(429).json({
        error: `Too many requests. Please wait ${retryAfterSec}s before trying again.`,
      });
      return;
    }

    existing.push(now);
    buckets.set(key, existing);
    if (buckets.size > 5000) {
      for (const [bKey, timestamps] of buckets.entries()) {
        if (timestamps.every((ts) => now - ts >= windowMs)) {
          buckets.delete(bKey);
        }
      }
    }
    next();
  };
}
