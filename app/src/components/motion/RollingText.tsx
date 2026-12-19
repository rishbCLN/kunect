// Text that rolls to its new value: the old words lift up and out, then the new ones rise in
// from below, inside a clipped line. For small live labels ("2 min ago", "2.4 km") that change
// while you're looking, so the change is noticed without flashing. Reduce Motion: it just changes.
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { dur, ease } from "../../lib/motion";
import { Text, type KTextProps } from "../ui/Text";

export function RollingText({ children, ...text }: Omit<KTextProps, "children"> & { children: string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(children);
  const roll = useSharedValue(0); // 0 resting, -1 gone up, 1 waiting below

  useEffect(() => {
    if (children === shown) return;
    if (reduced) return setShown(children);
    roll.value = withTiming(-1, { duration: dur.fast, easing: ease.accelerate }, (done) => {
      if (!done) return;
      runOnJS(setShown)(children);
      roll.value = 1;
      roll.value = withTiming(0, { duration: dur.base, easing: ease.decelerate });
    });
  }, [children]);

  const style = useAnimatedStyle(() => ({ opacity: 1 - Math.abs(roll.value), transform: [{ translateY: roll.value * 10 }] }));
  return (
    <View style={styles.clip}>
      <Animated.View style={style}>
        <Text {...text}>{shown}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({ clip: { overflow: "hidden" } });
