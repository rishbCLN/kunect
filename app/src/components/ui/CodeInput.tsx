// Six boxes for an invite code, backed by one hidden text field, so typing, pasting,
// autofill and Backspace all behave like a normal field.
//
// Motion: the box you're typing in has a blinking caret and a glowing edge; each character
// lands with a small bump of its box and a selection tick; when the sixth goes in, the row
// does a quick wave and a success tap, so a complete code feels complete.
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  ZoomIn,
} from "react-native-reanimated";
import { haptic, springs } from "../../lib/motion";
import { radius, space, useTheme } from "../../lib/theme";
import { Text } from "./Text";

const LENGTH = 6;
const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, LENGTH);

function Caret() {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const on = useSharedValue(1);
  useEffect(() => {
    if (!reduced) on.value = withRepeat(withSequence(withTiming(1, { duration: 450 }), withTiming(0, { duration: 350, easing: Easing.in(Easing.quad) })), -1, false);
  }, [reduced, on]);
  const style = useAnimatedStyle(() => ({ opacity: on.value }));
  return <Animated.View style={[styles.caret, { backgroundColor: c.brand }, style]} />;
}

function Box({ ch, index, active, wave }: { ch: string; index: number; active: boolean; wave: number }) {
  const { c } = useTheme();
  const bump = useSharedValue(1);
  const lift = useSharedValue(0);
  const glow = useSharedValue(active ? 1 : 0);
  const first = useRef(true);

  // A character arriving: the box swells a touch and settles.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (ch) bump.value = withSequence(withTiming(1.08, { duration: 70 }), withSpring(1, springs.release));
  }, [ch, bump]);

  // The whole code is in: a wave runs along the row, one box after another.
  useEffect(() => {
    if (wave) lift.value = withDelay(index * 45, withSequence(withSpring(-8, springs.snappy), withSpring(0, springs.release)));
  }, [wave, index, lift]);

  useEffect(() => {
    glow.value = withTiming(active ? 1 : 0, { duration: 160 });
  }, [active, glow]);

  const box = useAnimatedStyle(() => ({
    transform: [{ scale: bump.value }, { translateY: lift.value }],
    borderColor: glow.value > 0.5 ? c.brand : ch ? c.borderStrong : c.border,
    borderWidth: 1.5 + glow.value * 0.5,
    shadowOpacity: glow.value * 0.6,
  }));

  return (
    <Animated.View style={[styles.box, { backgroundColor: ch ? c.surface3 : c.glass, shadowColor: c.brand }, box]}>
      {ch ? (
        <Animated.View key={ch} entering={ZoomIn.springify().damping(10)}>
          <Text variant="xl" mono style={{ fontSize: 24 }}>
            {ch}
          </Text>
        </Animated.View>
      ) : active ? (
        <Caret />
      ) : null}
    </Animated.View>
  );
}

export function CodeInput({ value, onChange, label, editable = true, onSubmit }: { value: string; onChange: (v: string) => void; label: string; editable?: boolean; onSubmit?: () => void }) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const [wave, setWave] = useState(0);
  const cursor = Math.min(value.length, LENGTH - 1);
  const prev = useRef(value);

  useEffect(() => {
    if (value.length > prev.current.length) {
      if (value.length === LENGTH) {
        setWave((w) => w + 1);
        haptic.success();
      } else haptic.select();
    }
    prev.current = value;
  }, [value]);

  return (
    <Pressable onPress={() => input.current?.focus()} accessibilityLabel={label} accessibilityHint="Type the six characters of your partner's code">
      <View style={styles.row}>
        {Array.from({ length: LENGTH }, (_, i) => (
          <Box key={i} index={i} ch={value[i] ?? ""} active={focused && i === cursor && value.length < LENGTH} wave={wave} />
        ))}
      </View>
      <TextInput
        ref={input}
        value={value}
        onChangeText={(t) => onChange(clean(t))}
        editable={editable}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={LENGTH}
        returnKeyType="send"
        onSubmitEditing={onSubmit}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        caretHidden
        style={styles.hidden}
        accessibilityLabel={label}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space[2] },
  box: { flex: 1, height: 62, borderRadius: radius.md, alignItems: "center", justifyContent: "center", shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
  caret: { width: 2.5, height: 26, borderRadius: 2 },
  hidden: { position: "absolute", opacity: 0, width: 1, height: 1 },
});
