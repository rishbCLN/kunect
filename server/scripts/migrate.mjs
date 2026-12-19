// Creates the database if needed, applies any new migrations from db/migrations,
// and lists what has been applied.
//   npm run db:migrate
// The app does this by itself when it starts, so this is for checking or preparing.
import path from "node:path";
import { dataDir, openDatabase } from "../db/database.mjs";

const db = openDatabase();
console.log(`Database ready: ${path.join(dataDir(), "kunect.db")}`);
for (const m of db.prepare("SELECT name, applied_at FROM schema_migrations ORDER BY version").all()) {
  console.log(`  ${m.name}  applied ${new Date(m.applied_at).toLocaleString()}`);
}
db.close();
