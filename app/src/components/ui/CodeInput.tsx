// Six boxes for an invite code, backed by one hidden text field, so typing, pasting,
// autofill and Backspace all behave like a normal field.
//
// Motion (DESIGN.md, section 5, "Code input"):
// - One focus ring for the whole row, not six borders switching on and off. It glides from box
//   to box, and while it travels its leading edge moves first and its trailing edge catches up,
//   so it stretches like something liquid and then settles back onto one box.
// - A character drops into its box and lands with a small overshoot, and the box gives under it.
//   Backspace lets the character fall out of the box instead of just vanishing.
// - Paste or autofill: the characters cascade in one after another, left to right.
// - Complete: the ring opens out to wrap the whole code and turns lime, a wave runs along the
//   row, and a success haptic plays. Delete a character and the ring closes back onto that box.
// - The caret stays solid while you type, then blinks with a soft fade.
// - Reduce Motion: the ring jumps instead of gliding, characters fade, no wave.
import { useEffect, useRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, TextInput, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  Easing,
  interpolateColor,
  Keyframe,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { dur, ease, haptic, springs } from "../../lib/motion";
import { radius, space, useTheme } from "../../lib/theme";
import { Text } from "./Text";

const LENGTH = 6;
const GAP = space[2];
/** How far the ring sits outside a box. */
const OUT = 3;
const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, LENGTH);

/** The ring's two edges: the one in front is stiff, the one behind is loose. */
const LEAD = { damping: 22, stiffness: 520, mass: 0.6, reduceMotion: ReduceMotion.System };
const TRAIL = { damping: 20, stiffness: 210, mass: 0.8, reduceMotion: ReduceMotion.System };

/** A character dropping into its box: falls in, overshoots a hair, lands. */
const charIn = (delay: number) =>
  new Keyframe({
    0: { opacity: 0, transform: [{ translateY: -16 }, { scale: 0.6 }] },
    55: { opacity: 1, transform: [{ translateY: 2 }, { scale: 1.08 }], easing: ease.decelerate },
    100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: ease.standard },
  })
    .duration(dur.slow)
    .delay(delay)
    .reduceMotion(ReduceMotion.System);

/** Backspace: the character drops out of the bottom of its box. */
const charOut = new Keyframe({
  0: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  100: { opacity: 0, transform: [{ translateY: 14 }, { scale: 0.7 }], easing: ease.accelerate },
})
  .duration(dur.fast)
  .reduceMotion(ReduceMotion.System);

function Caret() {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const on = useSharedValue(1);
  useEffect(() => {
    // Solid for a moment (a fresh caret means you just typed), then a soft fade blink.
    if (!reduced)
      on.value = withDelay(
        500,
        withRepeat(
          withSequence(
            withTiming(0, { duration: 260, easing: Easing.inOut(Easing.quad) }),
            withTiming(1, { duration: 260, easing: Easing.inOut(Easing.quad) }),
            withTiming(1, { duration: 380 }),
          ),
          -1,
          false,
        ),
      );
  }, [reduced, on]);
  const style = useAnimatedStyle(() => ({ opacity: on.value }));
  return <Animated.View style={[styles.caret, { backgroundColor: c.brand }, style]} />;
}

function Box({ ch, index, active, wave, delay }: { ch: string; index: number; active: boolean; wave: number; delay: number }) {
  const { c } = useTheme();
  const bump = useSharedValue(1);
  const lift = useSharedValue(0);
  const first = useRef(true);

  // A character landing: the box gives a little under it and springs back.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (ch) bump.value = withDelay(delay + 90, withSequence(withTiming(0.94, { duration: 70, easing: ease.decelerate }), withSpring(1, springs.release)));
  }, [ch, bump, delay]);

  // The whole code is in: a wave runs along the row, one box after another.
  useEffect(() => {
    if (wave) lift.value = withDelay(120 + index * 45, withSequence(withSpring(-8, springs.snappy), withSpring(0, springs.release)));
  }, [wave, index, lift]);

  const box = useAnimatedStyle(() => ({ transform: [{ scale: bump.value }, { translateY: lift.value }] }));

  return (
    <Animated.View style={[styles.box, { backgroundColor: ch ? c.surface3 : c.glass, borderColor: ch ? c.borderStrong : c.border }, box]}>
      {ch ? (
        <Animated.View key={ch} entering={charIn(delay)} exiting={charOut}>
          <Text variant="xl" mono style={styles.char}>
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
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const [wave, setWave] = useState(0);
  const [rowW, setRowW] = useState(0);
  const cursor = Math.min(value.length, LENGTH - 1);
  const complete = value.length === LENGTH;
  const prev = useRef(value);
  // Where a paste started: characters from here on cascade in.
  const burst = useRef(-1);

  // The ring: its left and right edges, whether it shows, and whether it's lime (complete).
  const left = useSharedValue(0);
  const right = useSharedValue(0);
  const shown = useSharedValue(0);
  const done = useSharedValue(0);
  const lastL = useRef<number | null>(null);

  useEffect(() => {
    if (value.length > prev.current.length) {
      if (complete) {
        setWave((w) => w + 1);
        haptic.success();
      } else haptic.select();
    }
    prev.current = value;
  }, [value, complete]);

  // Move the ring to the cursor's box, or around the whole row when the code is complete.
  useEffect(() => {
    if (rowW <= 0) return;
    const box = (rowW - GAP * (LENGTH - 1)) / LENGTH;
    const l = complete ? 0 : cursor * (box + GAP);
    const r = complete ? rowW : l + box;
    if (reduced || lastL.current === null) {
      left.value = l;
      right.value = r;
    } else {
      // Opening out to the whole row counts as moving both ways: both edges lead.
      const goingRight = l > lastL.current;
      const goingLeft = l < lastL.current || complete;
      left.value = withSpring(l, goingLeft ? LEAD : TRAIL);
      right.value = withSpring(r, goingRight || complete ? LEAD : TRAIL);
    }
    lastL.current = l;
    done.value = withTiming(complete ? 1 : 0, { duration: dur.base, easing: ease.standard });
  }, [cursor, complete, rowW, reduced]);

  useEffect(() => {
    shown.value = withTiming(focused || complete ? 1 : 0, { duration: dur.fast, easing: ease.standard });
  }, [focused, complete, shown]);

  const ring = useAnimatedStyle(() => ({
    left: left.value - OUT,
    width: Math.max(0, right.value - left.value) + OUT * 2,
    opacity: shown.value,
    borderColor: interpolateColor(done.value, [0, 1], [c.brand, c.lime]),
    shadowColor: interpolateColor(done.value, [0, 1], [c.brand, c.lime]),
  }));

  return (
    <Pressable onPress={() => input.current?.focus()} accessibilityLabel={label} accessibilityHint="Type the six characters of your partner's code">
      <View style={styles.row} onLayout={(e: LayoutChangeEvent) => setRowW(e.nativeEvent.layout.width)}>
        {Array.from({ length: LENGTH }, (_, i) => (
          <Box
            key={i}
            index={i}
            ch={value[i] ?? ""}
            active={focused && i === cursor && !complete}
            wave={wave}
            delay={!reduced && burst.current >= 0 && i >= burst.current ? (i - burst.current) * 55 : 0}
          />
        ))}
        <Animated.View pointerEvents="none" style={[styles.ring, ring]} />
      </View>
      <TextInput
        ref={input}
        value={value}
        onChangeText={(t) => {
          const next = clean(t);
          burst.current = next.length - value.length > 1 ? value.length : -1;
          onChange(next);
        }}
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
  row: { flexDirection: "row", gap: GAP },
  box: { flex: 1, height: 62, borderRadius: radius.md, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  ring: {
    position: "absolute",
    top: -OUT,
    bottom: -OUT,
    borderWidth: 2,
    borderRadius: radius.md + OUT,
    shadowOpacity: 0.6,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  char: { fontSize: 24 },
  caret: { width: 2.5, height: 26, borderRadius: 2 },
  hidden: { position: "absolute", opacity: 0, width: 1, height: 1 },
});
