// The one text component. Bricolage Grotesque for almost everything, Instrument Serif italic
// for the expressive words ("by choice", "live"), Geist Mono for codes and numbers.
import { Text as RNText, type TextProps } from "react-native";
import { c, FONT, type } from "../../lib/theme";

export type Weight = "regular" | "medium" | "semibold" | "bold" | "heavy";
export type Tone = "default" | "secondary" | "muted" | "brand" | "accent" | "lime" | "success" | "warning" | "danger" | "onBrand" | "onLime";

export interface KTextProps extends TextProps {
  variant?: keyof typeof type;
  weight?: Weight;
  tone?: Tone;
  /** Instrument Serif italic: for one or two words that carry feeling. */
  serif?: boolean;
  mono?: boolean;
  align?: "left" | "center" | "right";
  /** Uppercase, spaced-out label. */
  caps?: boolean;
}

const TONE: Record<Tone, string> = {
  default: c.text,
  secondary: c.text2,
  muted: c.text3,
  brand: c.brand,
  accent: c.accent,
  lime: c.lime,
  success: c.success,
  warning: c.warning,
  danger: c.danger,
  onBrand: c.onBrand,
  onLime: c.onLime,
};

/** Big display text is set tight, like a poster; small text gets a little air. */
function tracking(size: number, serif?: boolean, caps?: boolean): number {
  if (caps) return 1.4;
  if (serif) return -0.2;
  if (size >= 40) return -2;
  if (size >= 28) return -1.1;
  if (size >= 22) return -0.6;
  if (size >= 18) return -0.3;
  return 0;
}

export function Text({ variant = "md", weight = "regular", tone = "default", serif, mono, align, caps, style, ...rest }: KTextProps) {
  const t = type[variant];
  const family = mono ? FONT.mono : serif ? FONT.serif : FONT[weight];
  return (
    <RNText
      {...rest}
      style={[
        t,
        serif && { fontSize: t.fontSize * 1.12, lineHeight: t.lineHeight * 1.08 },
        caps && { fontSize: t.fontSize * 0.86, textTransform: "uppercase" },
        { color: TONE[tone], fontFamily: family, letterSpacing: tracking(t.fontSize, serif, caps), textAlign: align },
        style,
      ]}
    />
  );
}
