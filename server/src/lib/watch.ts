/**
 * The server's own clock. Every 30 seconds it looks at every open trip and SOS and acts on what
 * it finds (late, moving away, long stop, no answer, phone gone quiet), then sends the pushes
 * that wrote. Before this, those checks only ran when a phone called the server, so a trip whose
 * phone died never raised an alert: nobody's phone was calling.
 *
 * Kunect's server is one long-running Node process with SQLite, so a plain interval is enough;
 * everything it needs is in the database, so a restart loses nothing. It starts from
 * src/instrumentation.ts when the server starts. KUNECT_WATCH=off turns it off; KUNECT_WATCH_MS
 * changes how often it runs (the checks use 1 second so they don't wait).
 */
import { db, now, tx } from "./db";
import { flushPush } from "./push";
import { checkSosQuiet } from "./sos";
import { RULES } from "./tripRules";
import { checkTrip, type TripRow } from "./trips";
import type { ConnectionRow } from "./core";

/** One pass over every open trip and SOS. Returns how many trips it looked at. */
export function sweep(at = now()): number {
  return tx((d) => {
    const trips = d
      .prepare(
        `SELECT t.* FROM trips t JOIN connections c ON c.id = t.connection_id
         WHERE t.ended_at IS NULL AND c.status = 'active'`,
      )
      .all() as TripRow[];
    const conn = d.prepare("SELECT * FROM connections WHERE id = ?");
    for (const t of trips) {
      // One trip's bad row never stops the others being watched.
      try {
        checkTrip(d, conn.get(t.connection_id) as ConnectionRow, t, at);
      } catch (err) {
        console.error("[kunect] watch: trip check failed", t.id, err);
      }
    }
    checkSosQuiet(d, at);
    return trips.length;
  });
}

const g = globalThis as unknown as { __kunectWatch?: ReturnType<typeof setInterval> };

/** Starts the watch once per process (hot reloads in development reuse it). */
export function startWatch() {
  if (process.env.KUNECT_WATCH === "off" || g.__kunectWatch) return;
  const every = Number(process.env.KUNECT_WATCH_MS) || RULES.watchMs;
  db(); // open (and migrate) the database now, not on the first tick
  g.__kunectWatch = setInterval(() => {
    try {
      sweep();
    } catch (err) {
      console.error("[kunect] watch failed", err);
    }
    flushPush().catch(() => {});
  }, every);
  g.__kunectWatch.unref?.();
  console.log(`[kunect] watching trips and SOS every ${Math.round(every / 1000)} s`);
}
