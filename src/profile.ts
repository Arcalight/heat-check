import { cleanGear, type Gear } from './gear';

// A nickname and record kept on this phone. No accounts and nothing stored online.
export interface Profile { name: string; wins: number; losses: number; streak: number; best: number; gear: Gear }

const KEY = 'hc-profile';
export const NAME_MAX = 12;

const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(99_999, Math.floor(v))) : 0);

/** Tidy anything claiming to be a profile, including one sent by another phone. */
export function cleanProfile(v: unknown): Profile {
  const p = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const name = typeof p.name === 'string' ? p.name.replace(/[^\p{L}\p{N} _.!-]/gu, '').trim().slice(0, NAME_MAX) : '';
  return { name: name || 'Player', wins: count(p.wins), losses: count(p.losses), streak: count(p.streak), best: count(p.best), gear: cleanGear(p.gear) };
}
export function loadProfile(): Profile {
  try { return cleanProfile(JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { return cleanProfile({}); }
}
export function saveProfile(p: Profile) { localStorage.setItem(KEY, JSON.stringify(p)); }

export function recordResult(p: Profile, won: boolean): Profile {
  const streak = won ? p.streak + 1 : 0;
  return { ...p, wins: p.wins + +won, losses: p.losses + +!won, streak, best: Math.max(p.best, streak) };
}
