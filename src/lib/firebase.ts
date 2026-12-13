import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  doc,
  enableNetwork,
  Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { WORKSPACE_SCOPES } from './googleWorkspace.ts';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const firebaseAuth = getAuth(app);
const databaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;

function createFirestoreInstance(): Firestore {
  const settings = {
    experimentalAutoDetectLongPolling: true,
    ignoreUndefinedProperties: true,
  };
  try {
    return databaseId
      ? initializeFirestore(app, settings, databaseId)
      : initializeFirestore(app, settings);
  } catch {
    return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  }
}

export const db = createFirestoreInstance();

export async function ensureFirestoreOnline(): Promise<void> {
  try {
    await enableNetwork(db);
  } catch {
    // Ignore if browser itself has no network
  }
}

/**
 * Strict in-memory cache for Google Workspace OAuth access token.
 * Never persisted to localStorage or sessionStorage; cleared automatically on sign-out.
 */
let cachedWorkspaceAccessToken: string | null = null;
const tokenListeners = new Set<(token: string | null) => void>();

function setWorkspaceAccessToken(token: string | null) {
  cachedWorkspaceAccessToken = token;
  tokenListeners.forEach((cb) => cb(token));
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceAccessToken;
}

export function clearWorkspaceAccessToken(): void {
  setWorkspaceAccessToken(null);
}

export function subscribeWorkspaceToken(cb: (token: string | null) => void): () => void {
  tokenListeners.add(cb);
  cb(cachedWorkspaceAccessToken);
  return () => {
    tokenListeners.delete(cb);
  };
}

onAuthStateChanged(firebaseAuth, (fbUser) => {
  if (!fbUser) {
    setWorkspaceAccessToken(null);
  }
});

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
    authInfo: {
      userId: firebaseAuth.currentUser?.uid,
      email: firebaseAuth.currentUser?.email,
      emailVerified: firebaseAuth.currentUser?.emailVerified,
      isAnonymous: firebaseAuth.currentUser?.isAnonymous,
    },
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore client is offline. Operating with cached PWA shell.');
      return false;
    }
    return false;
  }
}

function buildGoogleProvider(includeWorkspaceScopes = true, forceConsent = false): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  if (includeWorkspaceScopes) {
    for (const scope of WORKSPACE_SCOPES) {
      provider.addScope(scope);
    }
  }
  provider.setCustomParameters(
    forceConsent ? { prompt: 'consent select_account' } : { prompt: 'select_account' }
  );
  return provider;
}

export async function signInWithGooglePopup(): Promise<User> {
  const provider = buildGoogleProvider(true, false);
  const result = await signInWithPopup(firebaseAuth, provider);
  const cred = GoogleAuthProvider.credentialFromResult(result);
  if (cred?.accessToken) {
    setWorkspaceAccessToken(cred.accessToken);
  }
  return result.user;
}

export async function connectGoogleWorkspacePopup(): Promise<string> {
  const provider = buildGoogleProvider(true, true);
  const current = firebaseAuth.currentUser;
  const result = current
    ? await reauthenticateWithPopup(current, provider)
    : await signInWithPopup(firebaseAuth, provider);
  const cred = GoogleAuthProvider.credentialFromResult(result);
  const token = cred?.accessToken || null;
  setWorkspaceAccessToken(token);
  if (!token) {
    throw new Error('No Google Workspace OAuth access token was returned by the popup.');
  }
  return token;
}

export async function signOutFirebase(): Promise<void> {
  clearWorkspaceAccessToken();
  await signOut(firebaseAuth);
}
