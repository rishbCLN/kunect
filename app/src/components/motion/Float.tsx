// A gentle, endless bob and sway for decorative things (stickers), so a still screen still
// feels alive. Each instance gets its own rhythm from `seed`, so nothing moves in lockstep.
// Stops completely with Reduce Motion.
import { useEffect, type ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withTiming, type EntryExitAnimationFunction } from "react-native-reanimated";

export function Float({
  children,
  seed = 0,
  amount = 6,
  sway = 4,
  style,
  entering,
}: {
  children: ReactNode;
  seed?: number;
  /** How far it bobs up and down, in points. */
  amount?: number;
  /** How far it rocks, in degrees. */
  sway?: number;
  style?: StyleProp<ViewStyle>;
  entering?: EntryExitAnimationFunction | object;
}) {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    const period = 2600 + (seed % 4) * 450;
    t.value = withDelay((seed % 5) * 220, withRepeat(withTiming(1, { duration: period, easing: Easing.inOut(Easing.sin) }), -1, true));
  }, [reduced, seed, t]);
  const style2 = useAnimatedStyle(() => ({
    transform: [{ translateY: (t.value - 0.5) * 2 * amount }, { rotate: `${(t.value - 0.5) * 2 * sway}deg` }],
  }));
  return (
    <Animated.View style={style} entering={entering as never}>
      <Animated.View style={style2}>{children}</Animated.View>
    </Animated.View>
  );
}
