/**
 * ------------------------------------------------------------------
 * Presence Service
 * ------------------------------------------------------------------
 * Tracks which VSCode windows (clients) are actively using an account,
 * in memory only. Used by the UI to show which other workspaces are
 * currently using an account.
 *
 * Each webview has a stable clientId and sends a heartbeat (with its
 * workspace folder name) while the account is its current account. An
 * entry is active if lastSeen is within PRESENCE_TTL_MS.
 *
 * Main functions:
 * - heartbeatPresence()       : Register/refresh a client using an account
 * - releasePresence()         : Remove a client when it switches account or closes
 * - countOtherWindows()       : Count other clients using an account
 * - getOtherWindowProjects()  : Workspace names of other clients using an account
 * ------------------------------------------------------------------
 */

// ─── Constants ──────────────────────────────────────────────────────────

const PRESENCE_TTL_MS = 45 * 1000;

const UNKNOWN_PROJECT = 'Unknown project';

// ─── State ──────────────────────────────────────────────────────────────

interface PresenceEntry {
  lastSeen: number;
  projectName: string;
}

/** accountId → (clientId → entry) */
const presence = new Map<string, Map<string, PresenceEntry>>();

// ─── Internal helpers ───────────────────────────────────────────────────

const pruneAccount = (accountId: string, now: number): void => {
  const clients = presence.get(accountId);
  if (!clients) return;
  for (const [clientId, entry] of clients.entries()) {
    if (now - entry.lastSeen > PRESENCE_TTL_MS) clients.delete(clientId);
  }
  if (clients.size === 0) presence.delete(accountId);
};

const normalizeProjectName = (projectName: unknown): string => {
  if (typeof projectName !== 'string') return UNKNOWN_PROJECT;
  const trimmed = projectName.trim().slice(0, 100);
  return trimmed || UNKNOWN_PROJECT;
};

// ─── Public API ─────────────────────────────────────────────────────────

/**
 * Register/refresh that `clientId` is active on `accountId`.
 * Returns the number of OTHER windows also active on that account.
 */
export const heartbeatPresence = (
  accountId: string,
  clientId: string,
  projectName?: string,
): number => {
  const now = Date.now();
  pruneAccount(accountId, now);

  let clients = presence.get(accountId);
  if (!clients) {
    clients = new Map();
    presence.set(accountId, clients);
  }
  clients.set(clientId, {
    lastSeen: now,
    projectName: normalizeProjectName(projectName),
  });

  let others = 0;
  for (const id of clients.keys()) {
    if (id !== clientId) others++;
  }
  return others;
};

/**
 * Remove `clientId` from `accountId` (on account switch or webview close).
 */
export const releasePresence = (accountId: string, clientId: string): void => {
  const clients = presence.get(accountId);
  if (!clients) return;
  clients.delete(clientId);
  if (clients.size === 0) presence.delete(accountId);
};

/**
 * Count clients other than `selfClientId` active on `accountId`.
 */
export const countOtherWindows = (
  accountId: string,
  selfClientId: string | null | undefined,
): number => {
  const now = Date.now();
  pruneAccount(accountId, now);
  const clients = presence.get(accountId);
  if (!clients) return 0;
  let others = 0;
  for (const id of clients.keys()) {
    if (id !== selfClientId) others++;
  }
  return others;
};

/**
 * Workspace names of clients other than `selfClientId` active on `accountId`.
 */
export const getOtherWindowProjects = (
  accountId: string,
  selfClientId: string | null | undefined,
): string[] => {
  const now = Date.now();
  pruneAccount(accountId, now);
  const clients = presence.get(accountId);
  if (!clients) return [];
  const projects: string[] = [];
  for (const [id, entry] of clients.entries()) {
    if (id !== selfClientId) projects.push(entry.projectName);
  }
  return projects;
};