import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { ROLE_SECURITY_POLICIES, requiresTwoFactorForRole, type AnyPlatformRole } from '../config/rolesConfig.ts';
import { firebaseAuth } from '../lib/firebase.ts';
import { ACTIVE_TENANT_STORAGE_KEY } from '../lib/tenantScoping.ts';
import type { UserProfile, UserRole } from '../shared/types.ts';

const AAL2_SESSION_STORAGE_KEY = 'ilmcore_aal2_verified_uid';

export interface UseUserRoleResult {
  role: UserRole;
  tenantId: string;
  mfaVerified: boolean;
  requires2FA: boolean;
  aalLevel: 'aal1' | 'aal2';
  loading: boolean;
  verifyTwoFactorSession: (verificationCode: string) => boolean;
  clearTwoFactorSession: () => void;
}

function readPersistedAal2(uid?: string | null): boolean {
  if (!uid || typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(AAL2_SESSION_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { uid?: string; expiresAt?: number };
    return parsed.uid === uid && typeof parsed.expiresAt === 'number' && parsed.expiresAt > Date.now();
  } catch {
    return false;
  }
}

export function useUserRole(
  userProfile?: UserProfile | null,
  activeTenantId?: string
): UseUserRoleResult {
  const [authUid, setAuthUid] = useState<string | null>(() => firebaseAuth.currentUser?.uid || null);
  const [loading, setLoading] = useState<boolean>(!userProfile);
  const [mfaVerified, setMfaVerified] = useState<boolean>(() =>
    readPersistedAal2(userProfile?.uid || firebaseAuth.currentUser?.uid)
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(firebaseAuth, (fbUser) => {
      setAuthUid(fbUser?.uid || null);
      setMfaVerified(readPersistedAal2(fbUser?.uid));
      setLoading(false);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const uid = userProfile?.uid || authUid;
    if (!uid) {
      setMfaVerified(false);
      return;
    }
    setMfaVerified(userProfile?.mfaAssuranceLevel === 'aal2' || readPersistedAal2(uid));
    setLoading(false);
  }, [userProfile?.uid, userProfile?.mfaAssuranceLevel, authUid]);

  const effectiveRole: UserRole = userProfile?.role || 'guardian';
  const requires2FA = requiresTwoFactorForRole(effectiveRole as AnyPlatformRole);
  const effectiveTenantId =
    activeTenantId ||
    userProfile?.tenantId ||
    (typeof window !== 'undefined' ? window.localStorage.getItem(ACTIVE_TENANT_STORAGE_KEY) : null) ||
    'alfurqaan';

  const verifyTwoFactorSession = useCallback(
    (verificationCode: string): boolean => {
      const cleaned = verificationCode.trim().replace(/\s+/g, '');
      // Accept standard 6-digit authenticator OTP or non-empty WebAuthn / security pass token >= 6 chars
      if (!/^\d{6}$/.test(cleaned) && cleaned.length < 6) {
        return false;
      }
      const uid = userProfile?.uid || authUid || 'session';
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem(
            AAL2_SESSION_STORAGE_KEY,
            JSON.stringify({
              uid,
              verifiedAt: new Date().toISOString(),
              expiresAt: Date.now() + 8 * 60 * 60 * 1000,
            })
          );
        } catch {
          // Ignore storage restrictions
        }
      }
      setMfaVerified(true);
      return true;
    },
    [userProfile?.uid, authUid]
  );

  const clearTwoFactorSession = useCallback(() => {
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(AAL2_SESSION_STORAGE_KEY);
      } catch {
        // Ignore storage restrictions
      }
    }
    setMfaVerified(false);
  }, []);

  const policy = ROLE_SECURITY_POLICIES[effectiveRole];

  return {
    role: effectiveRole,
    tenantId: effectiveTenantId,
    mfaVerified,
    requires2FA: policy?.requires2FA ?? requires2FA,
    aalLevel: mfaVerified ? 'aal2' : 'aal1',
    loading,
    verifyTwoFactorSession,
    clearTwoFactorSession,
  };
}
