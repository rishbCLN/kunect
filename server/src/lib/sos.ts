/**
 * SOS: one deliberate hold sends your partner an urgent alert with where you are and your
 * battery, even while sharing is paused, because sending it is your choice at that moment.
 * While it's on, your phone keeps the spot fresh (every minute, while Kunect is open) until you
 * say you're safe, or for a day at most. It tells your partner, not emergency services.
 */
import { iso, newId, now, tx, type Db } from "./db";
import { nameOf, notify, partnerOf, requireActive, type ConnectionRow } from "./core";
import { ApiError } from "./errors";
import { RULES, take } from "./limits";
import { RULES as TRIP_RULES } from "./tripRules";
import type { SosView } from "./types";

const SOS_MS = 24 * 60 * 60_000;

interface SosRow {
  id: string;
  user_id: string;
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  battery_pct: number | null;
  created_at: number;
  updated_at: number;
  resolved_at: number | null;
  quiet_notified: number;
}

function readSpot(input: Record<string, unknown>) {
  const lat = typeof input.lat === "number" && Number.isFinite(input.lat) && Math.abs(input.lat) <= 90 ? input.lat : null;
  const lng = typeof input.lng === "number" && Number.isFinite(input.lng) && Math.abs(input.lng) <= 180 ? input.lng : null;
  const spot = lat != null && lng != null ? { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 } : null;
  const accuracy = spot && typeof input.accuracy === "number" && input.accuracy >= 0 && Number.isFinite(input.accuracy) ? Math.round(input.accuracy) : null;
  const b = input.battery as { level?: unknown } | undefined;
  const battery = b && typeof b.level === "number" && b.level >= 0 && b.level <= 1 ? Math.round(b.level * 100) : null;
  return { spot, accuracy, battery };
}

function openSos(d: Db, connectionId: string, userId: string): SosRow | undefined {
  return d
    .prepare("SELECT * FROM sos_alerts WHERE connection_id = ? AND user_id = ? AND resolved_at IS NULL AND created_at > ? ORDER BY created_at DESC LIMIT 1")
    .get(connectionId, userId, now() - SOS_MS) as SosRow | undefined;
}

/** Sends an SOS, or refreshes the spot of the one already on. A location helps but isn't required. */
export async function sendSos(userId: string, input: Record<string, unknown>): Promise<{ id: string; refreshed: boolean }> {
  const { spot, accuracy, battery } = readSpot(input);
  const existing = tx((d) => openSos(d, requireActive(d, userId).id, userId));
  if (existing) {
    // Already on: this is the phone keeping the spot fresh. No new alert.
    tx((d) => {
      d.prepare("UPDATE sos_alerts SET lat = coalesce(?, lat), lng = coalesce(?, lng), accuracy_m = CASE WHEN ? IS NULL THEN accuracy_m ELSE ? END, battery_pct = coalesce(?, battery_pct), updated_at = ?, quiet_notified = 0 WHERE id = ?").run(
        spot?.lat ?? null,
        spot?.lng ?? null,
        spot?.lat ?? null,
        accuracy,
        battery,
        now(),
        existing.id,
      );
    });
    return { id: existing.id, refreshed: true };
  }
  take(`sos:user:${userId}`, RULES.sos);
  return tx((d) => {
    const c = requireActive(d, userId);
    const id = newId();
    const t = now();
    d.prepare("INSERT INTO sos_alerts (id, connection_id, user_id, lat, lng, accuracy_m, battery_pct, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
      id, c.id, userId, spot?.lat ?? null, spot?.lng ?? null, accuracy, battery, t, t,
    );
    const who = nameOf(d, userId);
    notify(
      d,
      partnerOf(c, userId),
      "sos",
      spot ? `${who} sent an SOS. Open Kunect to see where they are and call them.` : `${who} sent an SOS, but their phone couldn't get a location. Try calling them.`,
      `🆘 SOS from ${who}`,
    );
    return { id, refreshed: false };
  });
}

export async function resolveSos(userId: string): Promise<void> {
  tx((d) => {
    const c = requireActive(d, userId);
    const s = openSos(d, c.id, userId);
    if (!s) throw new ApiError(409, "You don't have an SOS on.");
    d.prepare("UPDATE sos_alerts SET resolved_at = ? WHERE id = ?").run(now(), s.id);
    notify(d, partnerOf(c, userId), "sos_safe", `${nameOf(d, userId)} says they're safe now.`);
  });
}

/**
 * An SOS whose phone stopped refreshing its spot for 5 minutes: tell the partner once, with the
 * last spot and battery, because the phone may have died or been taken. Run by the watch.
 */
export function checkSosQuiet(d: Db, at = now()) {
  const quiet = d
    .prepare(
      `SELECT s.*, c.requester_id, c.addressee_id FROM sos_alerts s JOIN connections c ON c.id = s.connection_id
       WHERE s.resolved_at IS NULL AND s.quiet_notified = 0 AND s.created_at > ? AND s.updated_at <= ? AND c.status = 'active'`,
    )
    .all(at - SOS_MS, at - TRIP_RULES.quietMs) as Array<SosRow & { requester_id: string; addressee_id: string }>;
  for (const s of quiet) {
    d.prepare("UPDATE sos_alerts SET quiet_notified = 1 WHERE id = ?").run(s.id);
    const partner = s.requester_id === s.user_id ? s.addressee_id : s.requester_id;
    const who = nameOf(d, s.user_id);
    const mins = Math.round((at - s.updated_at) / 60_000);
    notify(
      d,
      partner,
      "sos_quiet",
      `${who}'s SOS hasn't updated for ${mins} min. Their phone may be off or out of signal.${s.lat != null ? " Their last spot is on the map in Kunect." : ""}${s.battery_pct != null ? ` Battery was ${s.battery_pct}%.` : ""} Call them, or call 112 if you can't reach them.`,
      `📵 ${who.split(" ")[0]}'s SOS went quiet`,
    );
  }
}

function view(s: SosRow | undefined): SosView | null {
  if (!s) return null;
  return {
    id: s.id,
    at: iso(s.created_at),
    updatedAt: iso(s.updated_at),
    location: s.lat != null && s.lng != null ? { lat: s.lat, lng: s.lng, accuracy: s.accuracy_m, createdAt: iso(s.updated_at) } : null,
    battery: s.battery_pct,
  };
}

/** Your own SOS, and your partner's: theirs shows even while paused, since they chose to send it. */
export function sosFor(d: Db, c: ConnectionRow, userId: string): { mine: SosView | null; partner: SosView | null } {
  return { mine: view(openSos(d, c.id, userId)), partner: view(openSos(d, c.id, partnerOf(c, userId))) };
}
