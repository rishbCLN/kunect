// Creates two demo accounts (not connected) so you can show the pairing flow.
//   npm run seed
// Then sign in as one on each phone (or sign out and in as the other on one phone).
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { openDatabase } from "../db/database.mjs";

const db = openDatabase(); // also creates or updates the schema
const password = "close by choice";
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const demo = [
  { name: "Asha", email: "asha@example.com", inviteCode: "ASHA22", emoji: "🌻", vibe: "sunset", mood: "studying at the library" },
  { name: "Rohan", email: "rohan@example.com", inviteCode: "ROHAN2", emoji: "🎧", vibe: "lagoon", mood: "on my way to practice" },
];

const emailTaken = db.prepare("SELECT 1 FROM users WHERE email = ?");
const codeTaken = db.prepare("SELECT 1 FROM users WHERE invite_code = ?");
const insert = db.prepare(
  "INSERT INTO users (id, name, email, password_hash, invite_code, created_at, emoji, vibe, mood) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
);

for (const d of demo) {
  if (emailTaken.get(d.email)) {
    console.log(`- ${d.email} already exists, skipped`);
    continue;
  }
  // Invite codes must be unique: pick a random one if the demo code is taken.
  while (codeTaken.get(d.inviteCode)) {
    d.inviteCode = Array.from({ length: 6 }, () => alphabet[crypto.randomInt(alphabet.length)]).join("");
  }
  insert.run(crypto.randomUUID(), d.name, d.email, await bcrypt.hash(password, 10), d.inviteCode, Date.now(), d.emoji, d.vibe, d.mood);
  console.log(`+ ${d.name}: ${d.email} / ${password}  (invite code ${d.inviteCode})`);
}
db.close();
