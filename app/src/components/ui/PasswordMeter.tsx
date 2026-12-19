// How strong a new password is, as four segments that fill on a spring, with a word.
//
// It mirrors the server's rules (server/src/lib/passwords.ts): 8 characters at least, no
// symbol rules, and the passwords people try first count as weak. The server has the final
// say; this only helps before you press the button.
//
// Motion: each segment fills from the left, one a beat after the other, in the colour of the
// level reached, so going from "okay" to "strong" reads as the bar charging up. Reduce Motion
// changes colour and width with no spring.
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import { springs } from "../../lib/motion";
import { c, radius, space } from "../../lib/theme";
import { Text } from "./Text";

const COMMON = ["password", "12345678", "123456789", "qwerty", "iloveyou", "abc123", "11111111", "letmein", "welcome", "kunect", "admin", "monkey", "dragon", "football"];

export type Strength = 0 | 1 | 2 | 3 | 4;

/** True for the passwords people try first, or one made of your own email or name. */
export function isGuessable(password: string, about: { email?: string; name?: string } = {}): boolean {
  const flat = password.toLowerCase().replace(/\s+/g, "");
  const local = about.email?.split("@")[0]?.toLowerCase() ?? "";
  return (
    COMMON.some((w) => flat.includes(w)) ||
    /^(.)\1+$/.test(flat) ||
    (local.length >= 4 && flat.includes(local)) ||
    (!!about.name && flat === about.name.toLowerCase().replace(/\s+/g, ""))
  );
}

/** 0: too short. 1: weak. 2: okay. 3: good. 4: strong. */
export function strengthOf(password: string, about: { email?: string; name?: string } = {}): Strength {
  const length = [...password].length;
  if (length < 8) return 0;
  const flat = password.toLowerCase().replace(/\s+/g, "");
  if (isGuessable(password, about)) return 1;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  const unique = new Set(flat).size;
  let score = length >= 16 ? 3 : length >= 12 ? 2 : 1;
  if (kinds >= 3) score++;
  if (unique < 5) score--;
  return Math.max(1, Math.min(4, score)) as Strength;
}

const LEVELS = [
  { word: "at least 8 characters", color: c.text3 },
  { word: "weak", color: c.danger },
  { word: "okay", color: c.warning },
  { word: "good", color: c.lime },
  { word: "strong", color: c.success },
];

function Segment({ i, level }: { i: number; level: Strength }) {
  const reduced = useReducedMotion();
  const fill = useSharedValue(0);
  const tint = useSharedValue(level);
  useEffect(() => {
    const on = level > i ? 1 : 0;
    fill.value = reduced ? withTiming(on, { duration: 0 }) : withDelay(on ? i * 60 : (3 - i) * 40, withSpring(on, springs.snappy));
    tint.value = withTiming(level, { duration: reduced ? 0 : 200 });
  }, [level, i, fill, tint, reduced]);
  const style = useAnimatedStyle(() => ({
    width: `${fill.value * 100}%`,
    backgroundColor: interpolateColor(tint.value, [0, 1, 2, 3, 4], LEVELS.map((l) => l.color)),
  }));
  return (
    <View style={styles.track}>
      <Animated.View style={[styles.fill, style]} />
    </View>
  );
}

export function PasswordMeter({ password, email, name }: { password: string; email?: string; name?: string }) {
  const level = strengthOf(password, { email, name });
  const guessable = level === 1 && isGuessable(password, { email, name });
  const l = LEVELS[level];
  return (
    <View style={styles.wrap} accessible accessibilityLabel={`Password strength: ${l.word}`} accessibilityLiveRegion="polite">
      <View style={styles.row}>
        {[0, 1, 2, 3].map((i) => (
          <Segment key={i} i={i} level={level} />
        ))}
      </View>
      <Text variant="xs" weight="semibold" style={{ color: l.color }}>
        {password.length === 0
          ? "8 or more characters. A short phrase works well."
          : guessable
            ? "weak: easy to guess, pick something less common"
            : level === 1
              ? "weak: a longer phrase is stronger"
              : l.word}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[2] },
  row: { flexDirection: "row", gap: 6 },
  track: { flex: 1, height: 4, borderRadius: radius.full, backgroundColor: c.glassStrong, overflow: "hidden" },
  fill: { height: "100%", borderRadius: radius.full },
});
