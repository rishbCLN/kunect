// "No" as a motion: a quick sideways shudder that dies out like a real spring, plus an error
// haptic. With Reduce Motion it is only the haptic.
import { useCallback } from "react";
import { ReduceMotion, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { haptic } from "../../lib/motion";

export function useShake() {
  const x = useSharedValue(0);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const shake = useCallback(() => {
    haptic.error();
    // Start at rest with a hard sideways kick; the under-damped spring rings out by itself.
    x.value = 0;
    x.value = withSpring(0, { velocity: 1400, damping: 7, stiffness: 700, mass: 0.6, reduceMotion: ReduceMotion.System });
  }, [x]);
  return { style, shake };
}
