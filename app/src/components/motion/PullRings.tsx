// The pull-to-refresh mark: the logo's two rings, pulled together by your finger.
//
// As you pull past the top, two rings drop in from under the top bar, far apart. The further
// you pull, the closer they slide, and at the refresh point they overlap into the logo with a
// detent haptic and a little pop. Let go past it and, while the refresh runs, the linked rings
// orbit each other; when it's done they part and rise away. Pull back before the point and they
// drift apart again: nothing happens.
//
// iOS draws this from the scroll view's own overscroll; Android keeps its native pull spinner
// (Android scroll views don't overscroll past the top, so there is nothing to drive it), tinted
// to the brand.
import { useEffect } from "react";
import { Platform, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Circle, Defs, LinearGradient, Stop } from "react-native-svg";
import { dur, ease, haptic, springs } from "../../lib/motion";
import { BRAND } from "../../lib/theme";

/** How far past the top (points) a pull has to go to refresh. */
export const PULL_TO_REFRESH = 90;
const R = 11;

function Ring({ id }: { id: string }) {
  return (
    <Svg width={R * 2 + 6} height={R * 2 + 6}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={BRAND.rose} />
          <Stop offset="1" stopColor={BRAND.violet} />
        </LinearGradient>
      </Defs>
      <Circle cx={R + 3} cy={R + 3} r={R} fill="none" stroke={`url(#${id})`} strokeWidth={4} />
    </Svg>
  );
}

export function PullRings({ scrollY, refreshing, top }: { scrollY: SharedValue<number>; refreshing: boolean; top: number }) {
  const reduced = useReducedMotion();
  const spin = useSharedValue(0);
  const busy = useSharedValue(0);
  const armed = useSharedValue(0);
  const pop = useSharedValue(0);

  // The detent: crossing the refresh point either way ticks once.
  useAnimatedReaction(
    () => (-scrollY.value >= PULL_TO_REFRESH ? 1 : 0),
    (now, before) => {
      if (before === null || now === before || busy.value) return;
      armed.value = now;
      if (now) {
        pop.value = 0;
        pop.value = withSpring(1, springs.bouncy);
        runOnJS(haptic.select)();
      }
    },
  );

  useEffect(() => {
    busy.value = withTiming(refreshing ? 1 : 0, { duration: dur.base, easing: ease.standard });
    if (refreshing && !reduced) spin.value = withRepeat(withTiming(spin.value + 1, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, false);
    else spin.value = withTiming(Math.ceil(spin.value), { duration: dur.base });
  }, [refreshing, reduced, busy, spin]);

  const pull = () => {
    "worklet";
    // 0..1 while pulling; held at 1 while refreshing.
    return Math.max(Math.min(1, -scrollY.value / PULL_TO_REFRESH), busy.value);
  };
  const wrap = useAnimatedStyle(() => {
    const p = pull();
    return {
      opacity: interpolate(p, [0, 0.25], [0, 1], Extrapolation.CLAMP),
      transform: [
        { translateY: interpolate(p, [0, 1], [-24, 0], Extrapolation.CLAMP) },
        { rotate: `${spin.value * 360}deg` },
        { scale: 1 + 0.18 * Math.sin(Math.PI * Math.min(1, pop.value)) },
      ],
    };
  });
  // Apart at the start of a pull; overlapping like the logo at the refresh point.
  const left = useAnimatedStyle(() => ({ transform: [{ translateX: -interpolate(pull(), [0, 1], [26, 6], Extrapolation.CLAMP) }] }));
  const right = useAnimatedStyle(() => ({ transform: [{ translateX: interpolate(pull(), [0, 1], [26, 6], Extrapolation.CLAMP) }] }));

  if (Platform.OS !== "ios") return null;
  return (
    <View pointerEvents="none" style={[styles.host, { top }]}>
      <Animated.View style={[styles.pair, wrap]}>
        <Animated.View style={[styles.ring, left]}>
          <Ring id="pull-a" />
        </Animated.View>
        <Animated.View style={[styles.ring, right]}>
          <Ring id="pull-b" />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: "absolute", left: 0, right: 0, alignItems: "center", zIndex: 5 },
  pair: { width: 80, height: R * 2 + 6, alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute" },
});
