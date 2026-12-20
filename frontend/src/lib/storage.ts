/**
 * Client-side persistence helpers backed by localStorage.
 *
 * Keeps demo workspace state cleanly separated from per-user scoped storage
 * (`audittrace_history_<email>`, `audittrace_followups_<email>`,
 * `audittrace_role_<email>`). Never deletes `audittrace_users` on reset.
 */

import type { FollowUpEntry, HistoryRun, RoleLens, UserProfile } from "../types/audit";
import { normalizeEmail } from "./auth";

export const STORAGE_KEYS = {
  session: "audittrace_demo_session",
  profile: "audittrace_profile",
  role: "audittrace_role",
  history: "audittrace_history",
  followups: "audittrace_followups",
  activePacket: "audittrace_active_packet",
} as const;

export const DEFAULT_PROFILE: UserProfile = {
  firstName: "Auditor",
  lastName: "",
  email: "auditor@audittrace.demo",
  company: "AuditTrace Labs",
  industry: "Fintech",
  defaultPacketId: "infosys_9m_fy26",
};

/**
 * Format a full display name for profile menus, showing "Demo Auditor" for
 * the untouched default demo profile.
 */
export function getDisplayFullName(profile: UserProfile): string {
  const first = profile.firstName.trim();
  const last = profile.lastName.trim();
  if (first === "Auditor" && !last) {
    return "Demo Auditor";
  }
  return `${first} ${last}`.trim() || "Demo Auditor";
}

export const PACKET_ORDER = [
  "infosys_9m_fy26",
  "reliance_h1_fy27",
  "sample_planted_error",
  "apexnova_fy26",
  "veritas_fy26",
] as const;

function historyKey(userEmail?: string | null): string {
  return userEmail ? `${STORAGE_KEYS.history}_${normalizeEmail(userEmail)}` : STORAGE_KEYS.history;
}

function followUpsKey(userEmail?: string | null): string {
  return userEmail ? `${STORAGE_KEYS.followups}_${normalizeEmail(userEmail)}` : STORAGE_KEYS.followups;
}

function roleKey(userEmail?: string | null): string {
  return userEmail ? `${STORAGE_KEYS.role}_${normalizeEmail(userEmail)}` : STORAGE_KEYS.role;
}

function safeGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeSet(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

export function hasDemoSession(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEYS.session) === "1";
  } catch {
    return false;
  }
}

export function setDemoSession(active: boolean): void {
  try {
    if (active) {
      localStorage.setItem(STORAGE_KEYS.session, "1");
    } else {
      localStorage.removeItem(STORAGE_KEYS.session);
    }
  } catch {
    // Ignore storage errors
  }
}

export function loadProfile(): UserProfile {
  const saved = safeGet<Partial<UserProfile>>(STORAGE_KEYS.profile, {});
  const savedEmail = saved.email?.trim().toLowerCase() ?? "";
  const savedFirst = saved.firstName?.trim().toUpperCase() ?? "";
  const savedLast = saved.lastName?.trim().toUpperCase() ?? "";

  // Clear untouched legacy personal defaults so fresh visitors see a neutral demo persona
  if (
    savedEmail === "ashishjagdale584@gmail.com" ||
    (savedFirst === "ASHISH" && savedLast === "JAGDALE")
  ) {
    safeSet(STORAGE_KEYS.profile, DEFAULT_PROFILE);
    return { ...DEFAULT_PROFILE };
  }

  return {
    firstName: saved.firstName?.trim() || DEFAULT_PROFILE.firstName,
    lastName: saved.lastName?.trim() ?? DEFAULT_PROFILE.lastName,
    email: saved.email?.trim() || DEFAULT_PROFILE.email,
    company: saved.company?.trim() || DEFAULT_PROFILE.company,
    industry: saved.industry || DEFAULT_PROFILE.industry,
    defaultPacketId: saved.defaultPacketId || DEFAULT_PROFILE.defaultPacketId,
  };
}

export function saveProfile(profile: UserProfile): UserProfile {
  const normalized: UserProfile = {
    firstName: profile.firstName.trim() || DEFAULT_PROFILE.firstName,
    lastName: profile.lastName.trim(),
    email: profile.email.trim() || DEFAULT_PROFILE.email,
    company: profile.company.trim() || DEFAULT_PROFILE.company,
    industry: profile.industry || DEFAULT_PROFILE.industry,
    defaultPacketId: profile.defaultPacketId || DEFAULT_PROFILE.defaultPacketId,
  };
  safeSet(STORAGE_KEYS.profile, normalized);
  return normalized;
}

export function loadRole(userEmail?: string | null): RoleLens {
  try {
    const val = localStorage.getItem(roleKey(userEmail));
    if (val === "auditor" || val === "investor" || val === "analyst" || val === "reviewer") {
      return val;
    }
  } catch {
    // Ignore
  }
  return "auditor";
}

export function saveRole(role: RoleLens, userEmail?: string | null): void {
  try {
    localStorage.setItem(roleKey(userEmail), role);
  } catch {
    // Ignore
  }
}

export function loadActivePacketId(fallback: string): string {
  try {
    return localStorage.getItem(STORAGE_KEYS.activePacket) || fallback;
  } catch {
    return fallback;
  }
}

export function saveActivePacketId(packetId: string): void {
  try {
    localStorage.setItem(STORAGE_KEYS.activePacket, packetId);
  } catch {
    // Ignore
  }
}

export function loadHistory(userEmail?: string | null): HistoryRun[] {
  return safeGet<HistoryRun[]>(historyKey(userEmail), []);
}

export function saveHistory(runs: HistoryRun[], userEmail?: string | null): void {
  // Strip heavyweight trace steps from persisted reports to respect localStorage quota
  const compact = runs.slice(0, 30).map((run) => ({
    ...run,
    report: run.report
      ? {
          ...run.report,
          trace_steps: run.report.trace_steps.slice(-10),
        }
      : undefined,
  }));
  safeSet(historyKey(userEmail), compact);
}

export function loadFollowUps(userEmail?: string | null): FollowUpEntry[] {
  return safeGet<FollowUpEntry[]>(followUpsKey(userEmail), []);
}

export function saveFollowUps(entries: FollowUpEntry[], userEmail?: string | null): void {
  safeSet(followUpsKey(userEmail), entries.slice(0, 40));
}

/**
 * Clear only a registered user's scoped history, follow-ups, and role lens.
 */
export function clearUserWorkspaceData(userEmail: string): void {
  try {
    localStorage.removeItem(historyKey(userEmail));
    localStorage.removeItem(followUpsKey(userEmail));
    localStorage.removeItem(roleKey(userEmail));
  } catch {
    // Ignore
  }
}

/**
 * Clear only demo-mode keys; leaves registered user accounts and their data intact.
 */
export function resetAllDemoData(): void {
  try {
    Object.values(STORAGE_KEYS).forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}
