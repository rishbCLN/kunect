/**
 * Ring my phone: like Find My's "Play Sound", for the two of you. Your partner can make your
 * phone chime to help you find it, only if you allowed it in What you share. It stops when you
 * tap "Found it", when they cancel, or after a minute, and at most 3 rings go out in 10 minutes.
 *
 * A ring works while sharing is paused: it shares nothing about where you are.
 */
import { iso, newId, now, tx, type Db } from "./db";
import { nameOf, notify, partnerOf, requireActive, type ConnectionRow } from "./core";
import { ApiError } from "./errors";
import { RULES, take } from "./limits";
import type { RingState } from "./types";

/** A ring plays for this long unless someone stops it. */
export const RING_MS = 60_000;

interface RingRow {
  id: string;
  from_id: string;
  to_id: string;
  created_at: number;
  stopped_at: number | null;
}

function latestRing(d: Db, connectionId: string, toId: string): RingRow | undefined {
  return d.prepare("SELECT * FROM rings WHERE connection_id = ? AND to_id = ? ORDER BY created_at DESC LIMIT 1").get(connectionId, toId) as RingRow | undefined;
}

const ringing = (r: RingRow | undefined): r is RingRow => !!r && r.stopped_at == null && now() - r.created_at < RING_MS;

export async function ringPartner(userId: string): Promise<{ id: string; until: string }> {
  const pre = tx((d) => {
    const c = requireActive(d, userId);
    const partnerId = partnerOf(c, userId);
    const allowed = d.prepare("SELECT allow_ring FROM connection_members WHERE connection_id = ? AND user_id = ?").pluck().get(c.id, partnerId) === 1;
    if (!allowed) throw new ApiError(403, `${nameOf(d, partnerId)} hasn't allowed their phone to be rung. They can turn it on in What you share.`);
    if (ringing(latestRing(d, c.id, partnerId))) throw new ApiError(409, "Their phone is already ringing.");
    return c;
  });
  // Counted only once a ring could go out, so a refused one doesn't use up a try.
  take(`ring:user:${userId}`, RULES.ring);
  return tx((d) => {
    const c = requireActive(d, userId);
    if (c.id !== pre.id) throw new ApiError(409, "Your connection changed. Try again.");
    const partnerId = partnerOf(c, userId);
    const id = newId();
    const t = now();
    d.prepare("INSERT INTO rings (id, connection_id, from_id, to_id, created_at) VALUES (?, ?, ?, ?, ?)").run(id, c.id, userId, partnerId, t);
    const who = nameOf(d, userId);
    notify(d, partnerId, "ring", `${who} is ringing your phone to help you find it. Open Kunect to stop it.`, `${who} is ringing your phone`);
    return { id, until: iso(t + RING_MS) };
  });
}

/** Stops a ring: the person being rung ("Found it") or the one ringing (cancel). */
export async function stopRing(userId: string): Promise<void> {
  tx((d) => {
    const c = requireActive(d, userId);
    const partnerId = partnerOf(c, userId);
    const incoming = latestRing(d, c.id, userId);
    const outgoing = latestRing(d, c.id, partnerId);
    if (ringing(incoming)) {
      d.prepare("UPDATE rings SET stopped_at = ? WHERE id = ?").run(now(), incoming.id);
      notify(d, partnerId, "ring_found", `${nameOf(d, userId)} stopped the ring. Phone found.`);
    } else if (ringing(outgoing) && outgoing.from_id === userId) {
      d.prepare("UPDATE rings SET stopped_at = ? WHERE id = ?").run(now(), outgoing.id);
    } else {
      throw new ApiError(409, "Nothing is ringing.");
    }
  });
}

export function ringFor(d: Db, c: ConnectionRow, userId: string): RingState {
  const partnerId = partnerOf(c, userId);
  const incoming = latestRing(d, c.id, userId);
  const outgoing = latestRing(d, c.id, partnerId);
  return {
    incoming: ringing(incoming) ? { id: incoming.id, at: iso(incoming.created_at), until: iso(incoming.created_at + RING_MS) } : null,
    outgoing: outgoing && outgoing.from_id === userId && now() - outgoing.created_at < RING_MS + 5 * 60_000
      ? { id: outgoing.id, at: iso(outgoing.created_at), until: iso(outgoing.created_at + RING_MS), stoppedAt: outgoing.stopped_at == null ? null : iso(outgoing.stopped_at) }
      : null,
  };
}
