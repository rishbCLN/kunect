/**
 * Password rules and hashing, following NIST SP 800-63B and the OWASP cheat sheets:
 *  - at least 8 characters, and long ones are welcome (up to 256, so passphrases work);
 *  - no "must contain a symbol" rules, which only make passwords predictable;
 *  - refuse the passwords attackers try first, and ones made of your own name or email;
 *  - never cut a password short. bcrypt only reads the first 72 bytes, so the password is
 *    first turned into a fixed-length SHA-256 digest (base64, so it has no zero bytes) and
 *    that is what bcrypt hashes. Such hashes are stored with a "v2$" prefix; accounts made
 *    before this have a plain bcrypt hash, which still works and is upgraded at sign-in.
 */
import { compare, hash } from "bcryptjs";
import crypto from "crypto";
import { ApiError } from "./errors";

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 256;
const COST = 10;
const V2 = "v2$";

/**
 * The most common passwords in public breach lists (8 characters or more, since shorter ones
 * are refused anyway), plus words about this app. Compared without case or spaces.
 */
const COMMON = new Set(
  `password password1 password12 password123 password1234 passw0rd p@ssword p@ssw0rd 12345678 123456789 1234567890
  12341234 11111111 00000000 88888888 87654321 98765432 123123123 11223344 12121212 1q2w3e4r 1q2w3e4r5t 1qaz2wsx
  qwertyui qwertyuiop qwerty12 qwerty123 qwerty1234 asdfghjk asdfasdf zxcvbnm1 iloveyou iloveyou1 sunshine princess
  football baseball superman batman123 starwars whatever trustno1 letmein1 welcome1 welcome123 abcd1234 abc12345
  abcdefgh aaaaaaaa monkey123 dragon123 master123 shadow123 michael1 jennifer computer internet samsung1 iphone12
  charlie1 freedom1 liverpool chelsea1 arsenal1 manchester football1 changeme secret123 admin123 administrator
  qazwsxedc zaq12wsx q1w2e3r4 asdf1234 test1234 testtest hello123 helloworld lovely123 loveyou1 mypassword
  kunect kunect123 kunect1234 kunectapp location location1 together forever1 mylove123 babygirl sweetheart`.split(/\s+/),
);

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, "");

/** Throws a message the person can act on if `password` can't be used. */
export function checkNewPassword(password: unknown, about: { email?: string; name?: string } = {}): string {
  const value = typeof password === "string" ? password : "";
  const length = [...value].length;
  if (length < MIN_PASSWORD) throw new ApiError(400, `Your password needs at least ${MIN_PASSWORD} characters.`);
  if (length > MAX_PASSWORD) throw new ApiError(400, `Please keep your password under ${MAX_PASSWORD} characters.`);
  const flat = squash(value);
  if (COMMON.has(flat) || /^(.)\1+$/.test(flat)) {
    throw new ApiError(400, "That password is one of the first ones people try. Please pick something less common.");
  }
  const local = about.email?.split("@")[0]?.toLowerCase() ?? "";
  if ((about.email && flat === squash(about.email)) || (local.length >= 4 && flat.includes(local))) {
    throw new ApiError(400, "Your password can't contain your email.");
  }
  if (about.name && squash(about.name).length >= 3 && flat === squash(about.name)) {
    throw new ApiError(400, "Your password can't be your name.");
  }
  return value;
}

const digest = (password: string) => crypto.createHash("sha256").update(password, "utf8").digest("base64");

export async function hashPassword(password: string): Promise<string> {
  return V2 + (await hash(digest(password), COST));
}

/** Whether `password` matches `stored`. Long input is refused before any hashing work. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if ([...password].length > MAX_PASSWORD) return false;
  if (stored.startsWith(V2)) return compare(digest(password), stored.slice(V2.length));
  // Accounts made before v2: plain bcrypt, which only ever accepted up to 72 bytes.
  if (Buffer.byteLength(password, "utf8") > 72) return false;
  return compare(password, stored);
}

/** True when a stored hash is the old kind and should be replaced after a correct sign-in. */
export const needsUpgrade = (stored: string) => !stored.startsWith(V2);

let dummy: Promise<string> | null = null;
/** A real hash to compare against when an email has no account, so both take the same time. */
export const dummyHash = () => (dummy ??= hashPassword(crypto.randomBytes(16).toString("hex")));
