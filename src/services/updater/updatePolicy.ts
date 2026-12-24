/**
 * When to look for an update, and when it may interrupt the user.
 *
 * Pure functions over a small persisted record, so the "don't nag" rules live
 * in one place and can be changed without touching the UI.
 */

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Automatic checks run at most this often. */
export const CHECK_INTERVAL = DAY;
/** A card that was shown but not answered stays away this long. */
export const IGNORED_SNOOZE = DAY;
/** "Later" keeps every update card away this long. */
export const LATER_SNOOZE = 7 * DAY;

export type UpdatePrefs = {
  /** Look for updates without being asked. */
  autoCheck: boolean;
  /** Last check that reached the server (ms since epoch). */
  lastCheckedAt: number;
  /** No card before this time (ms since epoch). */
  snoozedUntil: number;
  /** The user chose never to be reminded of this version. */
  skippedVersion: string | null;
};

export const DEFAULT_PREFS: UpdatePrefs = {
  autoCheck: true,
  lastCheckedAt: 0,
  snoozedUntil: 0,
  skippedVersion: null,
};

export function isCheckDue(prefs: UpdatePrefs, now: number): boolean {
  if (!prefs.autoCheck) return false;
  // A clock that was moved back must not block checks until it catches up.
  return now < prefs.lastCheckedAt || now - prefs.lastCheckedAt >= CHECK_INTERVAL;
}

export function mayShowCard(
  prefs: UpdatePrefs,
  version: string,
  now: number,
): boolean {
  if (prefs.skippedVersion === version) return false;
  const snoozed =
    now < prefs.snoozedUntil && prefs.snoozedUntil - now <= LATER_SNOOZE;
  return !snoozed;
}

const STORAGE_KEY = "wordflow_update_prefs";

export function loadPrefs(): UpdatePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePrefs(prefs: UpdatePrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Without storage the defaults apply on the next start.
  }
}
