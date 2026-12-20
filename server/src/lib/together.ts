/**
 * Time together. When both of your latest shares are at the same spot, close in time, that's
 * time together: counted for the week, and the moment you meet is celebrated on both phones
 * (the "bump" that Zenly and Bump made popular). It's worked out from shares you already send.
 */
import { iso, now, type Db } from "./db";
import { distance, latestPoint, notify, partnerOf, type ConnectionRow } from "./core";
import type { TogetherState } from "./types";

/** Two shares this close (or within their combined accuracy, up to 300 m) count as together. */
const NEAR_M = 150;
const NEAR_MAX_M = 300;
/** A new "you're together" alert only after this long apart, so a short gap doesn't repeat it. */
const QUIET_GAP_MS = 2 * 60 * 60_000;
const WEEK_MS = 7 * 24 * 60 * 60_000;

interface SessionRow {
  id: number;
  started_at: number;
  last_seen_at: number;
}

function lastSession(d: Db, connectionId: string): SessionRow | undefined {
  return d.prepare("SELECT id, started_at, last_seen_at FROM together_sessions WHERE connection_id = ? ORDER BY last_seen_at DESC LIMIT 1").get(connectionId) as SessionRow | undefined;
}

/** How long a stretch together survives without fresh shares that confirm it. */
const holdMs = (c: ConnectionRow) => (c.interval_minutes * 2 + 5) * 60_000;

/** After a share: are you two together now? */
export function afterShareForTogether(d: Db, c: ConnectionRow, userId: string) {
  const a = latestPoint(d, c.id, userId);
  const b = latestPoint(d, c.id, partnerOf(c, userId));
  if (!a || !b) return;
  if (Math.abs(a.recorded_at - b.recorded_at) > Math.max(c.interval_minutes, 15) * 60_000) return;
  const near = Math.max(NEAR_M, Math.min(NEAR_MAX_M, (a.accuracy_m ?? 0) + (b.accuracy_m ?? 0)));
  if (distance(a, b) > near) return;
  const t = now();
  const last = lastSession(d, c.id);
  if (last && t - last.last_seen_at <= holdMs(c)) {
    d.prepare("UPDATE together_sessions SET last_seen_at = ? WHERE id = ?").run(t, last.id);
    return;
  }
  d.prepare("INSERT INTO together_sessions (connection_id, started_at, last_seen_at) VALUES (?, ?, ?)").run(c.id, Math.min(a.recorded_at, b.recorded_at), t);
  if (!last || t - last.last_seen_at > QUIET_GAP_MS) {
    for (const id of [c.requester_id, c.addressee_id]) notify(d, id, "together", "You two are together. 💞 Kunect is counting your time together this week.");
  }
}

export function togetherFor(d: Db, c: ConnectionRow): TogetherState {
  const t = now();
  const last = lastSession(d, c.id);
  const nowTogether = !!last && !c.paused_by && t - last.last_seen_at <= holdMs(c);
  const rows = d.prepare("SELECT started_at, last_seen_at FROM together_sessions WHERE connection_id = ? AND last_seen_at > ?").all(c.id, t - WEEK_MS) as SessionRow[];
  const weekMs = rows.reduce((sum, r) => sum + Math.max(0, r.last_seen_at - Math.max(r.started_at, t - WEEK_MS)), 0);
  return { since: nowTogether ? iso(last!.started_at) : null, weekMinutes: Math.round(weekMs / 60_000), weekTimes: rows.length };
}
