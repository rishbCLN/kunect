// Writes assets/sounds/ring.wav: Kunect's "find my phone" chime. A bright three-note bell
// (E6, G#6, B6, then the E6 an octave up) with a soft attack and long decay, 2.4 s, so it loops
// cleanly and cuts through a room without being harsh. Run: node scripts/make-ring-sound.mjs
import fs from "node:fs";
import path from "node:path";

const RATE = 22050;
const LENGTH = 2.4;
const notes = [
  { f: 1318.5, at: 0.0 },
  { f: 1661.2, at: 0.16 },
  { f: 1975.5, at: 0.32 },
  { f: 2637.0, at: 0.48 },
];
const n = Math.round(RATE * LENGTH);
const samples = new Float32Array(n);
for (const note of notes) {
  const start = Math.round(note.at * RATE);
  for (let i = start; i < n; i++) {
    const t = (i - start) / RATE;
    const attack = Math.min(1, t / 0.006);
    const decay = Math.exp(-t * 3.2);
    // A bell: the fundamental plus a quieter inharmonic partial.
    const v = Math.sin(2 * Math.PI * note.f * t) + 0.35 * Math.sin(2 * Math.PI * note.f * 2.76 * t) * Math.exp(-t * 6);
    samples[i] += 0.22 * attack * decay * v;
  }
}
const buf = Buffer.alloc(44 + n * 2);
buf.write("RIFF", 0);
buf.writeUInt32LE(36 + n * 2, 4);
buf.write("WAVE", 8);
buf.write("fmt ", 12);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20); // PCM
buf.writeUInt16LE(1, 22); // mono
buf.writeUInt32LE(RATE, 24);
buf.writeUInt32LE(RATE * 2, 28);
buf.writeUInt16LE(2, 32);
buf.writeUInt16LE(16, 34);
buf.write("data", 36);
buf.writeUInt32LE(n * 2, 40);
for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
const out = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "assets", "sounds", "ring.wav");
fs.writeFileSync(out, buf);
console.log(`wrote ${out} (${buf.length} bytes)`);
