/**
 * Client-side account registry and session helpers backed by localStorage.
 *
 * Uses Web Crypto API (`crypto.subtle.digest("SHA-256", ...)`) to hash
 * passwords before persisting records in `audittrace_users`. No credentials
 * are transmitted to any server.
 */

import type {
  AuthSession,
  IndustryOption,
  StoredUserRecord,
  UserProfile,
} from "../types/audit";

export const USERS_STORAGE_KEY = "audittrace_users";
export const AUTH_SESSION_KEY = "audittrace_auth_session";
const LEGACY_DEMO_SESSION_KEY = "audittrace_demo_session";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Normalize an email address for consistent case-insensitive lookups and key scoping.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Validate standard email address format.
 */
export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email.trim());
}

/**
 * Hash a plaintext password with SHA-256 via the browser Web Crypto API.
 */
export async function hashPassword(password: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Secure hashing is unavailable in this browser context.");
  }
  const encoded = new TextEncoder().encode(password);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Load all registered user records from `localStorage`.
 */
export function loadUsers(): StoredUserRecord[] {
  try {
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as StoredUserRecord[]) : [];
  } catch {
    return [];
  }
}

/**
 * Persist the registered user list to `localStorage`.
 */
export function saveUsers(users: StoredUserRecord[]): void {
  try {
    localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

/**
 * Find a registered user record by case-insensitive email.
 */
export function findUserByEmail(email: string): StoredUserRecord | null {
  const target = normalizeEmail(email);
  return loadUsers().find((u) => normalizeEmail(u.email) === target) ?? null;
}

export interface RegisterUserInput {
  firstName: string;
  lastName: string;
  company: string;
  industry: IndustryOption;
  email: string;
  password: string;
}

/**
 * Register a new client-side account in `audittrace_users`.
 */
export async function registerUser(
  input: RegisterUserInput,
): Promise<{ ok: true; user: StoredUserRecord } | { ok: false; error: string }> {
  const email = normalizeEmail(input.email);
  const users = loadUsers();
  if (users.some((u) => normalizeEmail(u.email) === email)) {
    return {
      ok: false,
      error: "An account with this email already exists. Please sign in.",
    };
  }

  let passwordHash: string;
  try {
    passwordHash = await hashPassword(input.password);
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }

  const record: StoredUserRecord = {
    email,
    passwordHash,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    company: input.company.trim(),
    industry: input.industry,
    createdAt: new Date().toISOString(),
  };

  saveUsers([...users, record]);
  return { ok: true, user: record };
}

/**
 * Authenticate an email and password against `audittrace_users`.
 */
export async function authenticateUser(
  email: string,
  password: string,
): Promise<{ ok: true; user: StoredUserRecord } | { ok: false; error: string }> {
  const user = findUserByEmail(email);
  if (!user) {
    return {
      ok: false,
      error: "No account found for this email. Create an account first or use Continue with demo account.",
    };
  }

  let candidateHash: string;
  try {
    candidateHash = await hashPassword(password);
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }

  if (candidateHash !== user.passwordHash) {
    return {
      ok: false,
      error: "Incorrect password. Please try again.",
    };
  }

  return { ok: true, user };
}

/**
 * Update editable profile fields for an existing registered user record.
 */
export function updateRegisteredUser(
  email: string,
  updates: {
    firstName: string;
    lastName: string;
    company: string;
    industry: IndustryOption;
  },
): StoredUserRecord | null {
  const target = normalizeEmail(email);
  const users = loadUsers();
  const idx = users.findIndex((u) => normalizeEmail(u.email) === target);
  if (idx === -1) return null;

  const updated: StoredUserRecord = {
    ...users[idx],
    firstName: updates.firstName.trim() || users[idx].firstName,
    lastName: updates.lastName.trim() || users[idx].lastName,
    company: updates.company.trim() || users[idx].company,
    industry: updates.industry,
  };
  users[idx] = updated;
  saveUsers(users);
  return updated;
}

/**
 * Read the current active auth session, validating registered account existence.
 */
export function loadAuthSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AuthSession>;
      if (parsed.authMode === "demo") {
        return { authMode: "demo", activeUserEmail: null };
      }
      if (parsed.authMode === "account" && parsed.activeUserEmail) {
        const user = findUserByEmail(parsed.activeUserEmail);
        if (user) {
          return { authMode: "account", activeUserEmail: user.email };
        }
        return null;
      }
    }
    if (localStorage.getItem(LEGACY_DEMO_SESSION_KEY) === "1") {
      return { authMode: "demo", activeUserEmail: null };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Persist or clear the active auth session and keep legacy demo flag synced.
 */
export function saveAuthSession(session: AuthSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(AUTH_SESSION_KEY);
      localStorage.removeItem(LEGACY_DEMO_SESSION_KEY);
      return;
    }
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    if (session.authMode === "demo") {
      localStorage.setItem(LEGACY_DEMO_SESSION_KEY, "1");
    } else {
      localStorage.removeItem(LEGACY_DEMO_SESSION_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Map a stored registered account record into the UI UserProfile shape.
 */
export function userRecordToProfile(user: StoredUserRecord): UserProfile {
  return {
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    company: user.company,
    industry: user.industry,
    defaultPacketId: "",
  };
}
