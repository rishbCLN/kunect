// Kunect's design tokens. One dark look: near-black with a violet tint, glassy layers,
// loud gradients for the things that matter, and a color "vibe" per person.
// DESIGN.md at the project root documents every token: change them there and here together.
import type { Vibe } from "./types";

export const c = {
  bg: "#0A090E",
  bgRaised: "#121018",
  surface: "#17151E",
  surface2: "#201D29",
  surface3: "#2B2735",
  glass: "rgba(255,255,255,0.06)",
  glassStrong: "rgba(255,255,255,0.11)",
  border: "rgba(255,255,255,0.09)",
  borderStrong: "rgba(255,255,255,0.16)",
  text: "#F8F5FC",
  text2: "#BDB5C9",
  text3: "#8D859B",
  onBrand: "#FFFFFF",
  onLime: "#12140A",
  brand: "#FF3D8B",
  brandSoft: "rgba(255,61,139,0.16)",
  accent: "#9B6BFF",
  accentSoft: "rgba(155,107,255,0.16)",
  lime: "#C8FF4D",
  limeSoft: "rgba(200,255,77,0.14)",
  success: "#5CF29A",
  successSoft: "rgba(92,242,154,0.14)",
  warning: "#FFC15E",
  warningSoft: "rgba(255,193,94,0.15)",
  danger: "#FF6166",
  dangerSoft: "rgba(255,97,102,0.14)",
  overlay: "rgba(4,3,8,0.66)",
  shadow: "#000000",
} as const;

export type Colors = typeof c;

/** The brand gradient: hot pink into electric violet. */
export const BRAND = { rose: "#FF3D8B", magenta: "#D63CF0", violet: "#7B5CFF" } as const;
export const BRAND_GRADIENT = [BRAND.rose, BRAND.magenta, BRAND.violet] as const;

/** Each person's color theme: a two-stop gradient, an ink that reads on it, and a name. */
export const VIBE: Record<Vibe, { name: string; from: string; to: string; ink: string; emoji: string }> = {
  sunset: { name: "Sunset", from: "#FF8A3D", to: "#FF3D8B", ink: "#2A0A14", emoji: "🌅" },
  lagoon: { name: "Lagoon", from: "#2EE6D6", to: "#5B6CFF", ink: "#041A24", emoji: "🌊" },
  grape: { name: "Grape", from: "#B65CFF", to: "#FF4FD8", ink: "#1E0730", emoji: "🍇" },
  lime: { name: "Lime", from: "#D8FF4D", to: "#2BD67B", ink: "#0E1A04", emoji: "🍋" },
  candy: { name: "Candy", from: "#FF9BD2", to: "#FFE27A", ink: "#2A1420", emoji: "🍬" },
  ember: { name: "Ember", from: "#FFC15E", to: "#FF4B4B", ink: "#2A0D06", emoji: "🔥" },
};
export const VIBE_ORDER: Vibe[] = ["sunset", "lagoon", "grape", "lime", "candy", "ember"];

/** A person's vibe: the one they chose, or a steady one picked from their name. */
export function vibeOf(p: { name: string; vibe: Vibe | null }): Vibe {
  if (p.vibe) return p.vibe;
  let h = 0;
  for (const ch of p.name) h = (h * 31 + ch.codePointAt(0)!) % 9973;
  return VIBE_ORDER[h % VIBE_ORDER.length];
}

export const FONT = {
  regular: "BricolageGrotesque_400Regular",
  medium: "BricolageGrotesque_500Medium",
  semibold: "BricolageGrotesque_600SemiBold",
  bold: "BricolageGrotesque_700Bold",
  heavy: "BricolageGrotesque_800ExtraBold",
  serif: "InstrumentSerif_400Regular_Italic",
  mono: "GeistMono_600SemiBold",
} as const;

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 7: 28, 8: 32, 10: 40, 12: 48 } as const;
export const radius = { sm: 10, md: 16, lg: 22, xl: 28, xxl: 36, full: 999 } as const;
export const type = {
  xs: { fontSize: 12, lineHeight: 16 },
  sm: { fontSize: 14, lineHeight: 19 },
  md: { fontSize: 16, lineHeight: 22 },
  lg: { fontSize: 19, lineHeight: 25 },
  xl: { fontSize: 24, lineHeight: 29 },
  "2xl": { fontSize: 32, lineHeight: 36 },
  "3xl": { fontSize: 44, lineHeight: 46 },
  "4xl": { fontSize: 58, lineHeight: 58 },
} as const;
/** Minimum touch target. */
export const TAP = 44;

/**
 * The bar at the top of the signed-in and signed-out screens: the wordmark sits `space[5]` from
 * the left edge, centred in a bar this tall under the status bar. The intro lands its wordmark
 * exactly here, so it hands over to whichever screen is underneath without a jump.
 */
export const MASTHEAD = { height: 60, mark: 30, left: 20 } as const;

/** The two example people of the intro and the sign-in screen: two vibes, two emoji. */
export const DUO = [
  { name: "you", emoji: "🌻", vibe: "sunset" as Vibe },
  { name: "your person", emoji: "🎧", vibe: "lagoon" as Vibe },
] as const;

/** Kept as a hook so screens read like they would with a switchable theme. */
export function useTheme() {
  return { c, dark: true as const };
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name;
}
