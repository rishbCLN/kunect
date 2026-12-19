// A ring that drains linearly toward a value, e.g. the countdown to the next share.
import { useEffect, useId, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedProps, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";
import { BRAND, useTheme } from "../../lib/theme";

const ACircle = Animated.createAnimatedComponent(Circle);

export function ProgressRing({
  value,
  durationMs = 0,
  size = 112,
  stroke = 8,
  muted,
  label,
  children,
  color,
  color2,
}: {
  /** Gradient colors for the ring (the brand gradient by default). */
  color?: string;
  color2?: string;
  /** How full the ring is now, 0 to 1. It drains to 0 over `durationMs`. */
  value: number;
  durationMs?: number;
  size?: number;
  stroke?: number;
  muted?: boolean;
  label: string;
  children?: ReactNode;
}) {
  const { c } = useTheme();
  const gid = `ring${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const fill = useSharedValue(Math.max(0, Math.min(1, value)));

  useEffect(() => {
    fill.value = Math.max(0, Math.min(1, value));
    if (durationMs > 0) fill.value = withTiming(0, { duration: durationMs, easing: Easing.linear });
    return () => cancelAnimation(fill);
    // A new countdown starts when either changes.
  }, [value, durationMs, fill]);

  const props = useAnimatedProps(() => ({ strokeDashoffset: circ * (1 - fill.value) }));

  return (
    <View style={{ width: size, height: size }} accessible accessibilityRole="progressbar" accessibilityLabel={label}>
      <Svg width={size} height={size}>
        <Defs>
          <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={color ?? BRAND.rose} />
            <Stop offset="1" stopColor={color2 ?? BRAND.violet} />
          </LinearGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={c.glassStrong} strokeWidth={stroke} fill="none" />
        <ACircle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={muted ? c.borderStrong : `url(#${gid})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${circ} ${circ}`}
          animatedProps={props}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={[StyleSheet.absoluteFill, styles.center]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({ center: { alignItems: "center", justifyContent: "center", gap: 2 } });
