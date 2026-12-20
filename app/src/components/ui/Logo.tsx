// The Kunect mark (two linked rings) and the wordmark: "kunect" set heavy and tight, lowercase,
// with a hot dot like a notification you actually want.
import { StyleSheet } from "react-native";
import Animated, { makeMutable, useAnimatedStyle } from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";
import { BRAND, c } from "../../lib/theme";
import { Text } from "./Text";

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityRole="image" accessibilityLabel="Kunect">
      <Defs>
        <LinearGradient id="kunect-logo" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={BRAND.rose} />
          <Stop offset="0.55" stopColor={BRAND.magenta} />
          <Stop offset="1" stopColor={BRAND.violet} />
        </LinearGradient>
      </Defs>
      <Circle cx={24} cy={32} r={15} fill="none" stroke="url(#kunect-logo)" strokeWidth={6} />
      <Circle cx={40} cy={32} r={15} fill="none" stroke="url(#kunect-logo)" strokeWidth={6} />
    </Svg>
  );
}

/**
 * How hidden the top bar's wordmark is (1 = hidden) while the intro's own wordmark is flying
 * into its place. The intro drives it, so the two never show at once: the top bar's copy
 * appears exactly as the flying one lands and fades.
 */
export const mastheadHandoff = makeMutable(0);

export function Wordmark({ size = 30, masthead }: { size?: number; /** The top bar's wordmark, which the intro lands on. */ masthead?: boolean }) {
  const handoff = useAnimatedStyle(() => ({ opacity: masthead ? 1 - mastheadHandoff.value : 1 }));
  return (
    <Animated.View style={[styles.row, handoff]} accessibilityRole="header" accessibilityLabel="Kunect">
      <Text weight="heavy" style={{ fontSize: size, lineHeight: size * 1.1, letterSpacing: -size * 0.06, color: c.text }}>
        kunect
      </Text>
      <Animated.View style={[styles.dot, { width: size * 0.24, height: size * 0.24, borderRadius: size, marginBottom: size * 0.2, marginLeft: size * 0.04 }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end" },
  dot: { backgroundColor: BRAND.rose, shadowColor: BRAND.rose, shadowOpacity: 0.8, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
});
