// An on/off switch in Kunect's look: the knob springs across and the track fills with lime
// behind it, so the change reads as one motion. While a change is being saved the knob
// breathes, and if the server refuses it the knob springs back on its own (the value is
// whatever the server says, never what was tapped).
import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { interpolate, interpolateColor, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { haptic, springs } from "../../lib/motion";
import { c } from "../../lib/theme";

const W = 52;
const H = 32;
const KNOB = 26;

export function Toggle({ value, onChange, busy, disabled, label }: { value: boolean; onChange: (next: boolean) => void; busy?: boolean; disabled?: boolean; label: string }) {
  const on = useSharedValue(value ? 1 : 0);
  const breathe = useSharedValue(1);
  useEffect(() => {
    on.value = withSpring(value ? 1 : 0, springs.snappy);
  }, [value, on]);
  useEffect(() => {
    breathe.value = busy ? withRepeat(withSequence(withTiming(0.82, { duration: 380 }), withTiming(1, { duration: 380 })), -1) : withTiming(1);
  }, [busy, breathe]);
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(on.value, [0, 1], [c.surface3, c.lime]) }));
  const knob = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(on.value, [0, 1], [0, W - KNOB - 6]) }, { scale: breathe.value }],
    backgroundColor: interpolateColor(on.value, [0, 1], ["#D9D3E3", "#12140A"]),
  }));
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled, busy: !!busy }}
      disabled={disabled || busy}
      hitSlop={8}
      onPress={() => {
        haptic.select();
        onChange(!value);
      }}
      style={({ pressed }) => [disabled && styles.dim, pressed && styles.pressed]}
    >
      <Animated.View style={[styles.track, track]}>
        <View style={styles.inner}>
          <Animated.View style={[styles.knob, knob]} />
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: { width: W, height: H, borderRadius: H / 2, justifyContent: "center" },
  inner: { paddingHorizontal: 3 },
  knob: { width: KNOB, height: KNOB, borderRadius: KNOB / 2 },
  dim: { opacity: 0.45 },
  pressed: { transform: [{ scale: 0.96 }] },
});
