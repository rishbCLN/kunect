// Deletes all Kunect data (accounts, sessions, connections, locations, alerts).
//   npm run reset
// Stop the app first. The next start creates a fresh, empty database.
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "../db/database.mjs";

for (const name of ["kunect.db", "kunect.db-wal", "kunect.db-shm"]) {
  fs.rmSync(path.join(dataDir(), name), { force: true });
}
console.log("All Kunect data was deleted.");
