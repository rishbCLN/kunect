// A labelled text field, with an optional icon, hint, error and show-password button.
//
// Motion (DESIGN.md, section 5, "Fields"):
// - Focus: the edge warms from hairline to hot pink, the panel lightens and a glow blooms
//   around it, while the label and the icon cross over to pink. All of it rides one spring, so
//   tabbing quickly between fields never strobes.
// - Error: the field shudders once (the same spring shake as the forms), the edge and glow turn
//   red, and the message unfolds from under the field while the fields below make room smoothly.
//   Fixing it folds the message back away.
// - Show password: the eye blinks. It closes, swaps between open and crossed-out while shut,
//   and opens again.
// - Reduce Motion: colours still change, without the shake, the unfold or the blink.
import { Feather } from "@expo/vector-icons";
import { forwardRef, useEffect, useRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import Animated, {
  interpolateColor,
  Keyframe,
  LinearTransition,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { dur, ease, springs } from "../../lib/motion";
import { FONT, radius, space, TAP, useTheme } from "../../lib/theme";
import { useShake } from "../motion/useShake";
import { Text } from "./Text";

export interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string;
  icon?: keyof typeof Feather.glyphMap;
  /** A password field, with a button to show what was typed. */
  password?: boolean;
}

export type FieldRef = ComponentRef<typeof TextInput>;

/** The message under the field unfolds from behind it, and folds back. */
const noteIn = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: -10 }, { scaleY: 0.6 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }, { scaleY: 1 }], easing: ease.decelerate },
})
  .duration(dur.base)
  .reduceMotion(ReduceMotion.System);
const noteOut = new Keyframe({
  0: { opacity: 1, transform: [{ translateY: 0 }, { scaleY: 1 }] },
  100: { opacity: 0, transform: [{ translateY: -8 }, { scaleY: 0.6 }], easing: ease.accelerate },
})
  .duration(dur.fast)
  .reduceMotion(ReduceMotion.System);
const reflow = LinearTransition.springify().damping(22).stiffness(260).reduceMotion(ReduceMotion.System);

export const Field = forwardRef<FieldRef, FieldProps>(function Field({ label, hint, error, icon, password, style, onFocus, onBlur, ...input }, ref) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const { style: shakeStyle, shake } = useShake();

  const f = useSharedValue(0); // focus
  const e = useSharedValue(error ? 1 : 0); // error
  const lid = useSharedValue(1); // the eye: 1 open, 0 shut

  useEffect(() => {
    f.value = withSpring(focused ? 1 : 0, { ...springs.snappy, overshootClamping: true });
  }, [focused, f]);

  const hadError = useRef(!!error);
  useEffect(() => {
    e.value = withTiming(error ? 1 : 0, { duration: dur.base, easing: ease.standard });
    if (error && !hadError.current) shake();
    hadError.current = !!error;
  }, [error, e, shake]);

  const control = useAnimatedStyle(() => {
    const edge = interpolateColor(f.value, [0, 1], [c.border, c.brand]);
    const glow = interpolateColor(e.value, [0, 1], [c.brand, c.danger]);
    return {
      borderColor: interpolateColor(e.value, [0, 1], [edge, c.danger]),
      backgroundColor: interpolateColor(f.value, [0, 1], [c.glass, c.surface2]),
      shadowColor: glow,
      shadowOpacity: Math.max(f.value * 0.35, e.value * 0.3),
      shadowRadius: 4 + 10 * Math.max(f.value, e.value),
    };
  });
  const lit = useAnimatedStyle(() => ({ opacity: f.value }));
  const unlit = useAnimatedStyle(() => ({ opacity: 1 - f.value }));
  const eye = useAnimatedStyle(() => ({ transform: [{ scaleY: 0.08 + 0.92 * lid.value }] }));

  const toggle = () => setVisible((v) => !v);
  const blink = () => {
    if (reduced) return toggle();
    lid.value = withTiming(0, { duration: 90, easing: ease.accelerate }, (done) => {
      if (!done) return;
      runOnJS(toggle)();
      lid.value = withSpring(1, springs.snappy);
    });
  };

  // The hint that's there when the screen opens just appears; only later changes unfold.
  const settled = useRef(false);
  useEffect(() => {
    settled.current = true;
  }, []);

  const note = error ?? hint;
  return (
    <View style={styles.field}>
      <View style={styles.labelRow}>
        <Animated.View style={unlit}>
          <Text variant="xs" weight="semibold" tone="secondary" caps style={styles.label}>
            {label}
          </Text>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, lit]} pointerEvents="none">
          <Text variant="xs" weight="semibold" tone="brand" caps style={styles.label}>
            {label}
          </Text>
        </Animated.View>
      </View>
      <Animated.View style={[styles.control, control, shakeStyle]}>
        {icon && (
          <View>
            <Animated.View style={unlit}>
              <Feather name={icon} size={18} color={c.text3} />
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, lit]} pointerEvents="none">
              <Feather name={icon} size={18} color={c.brand} />
            </Animated.View>
          </View>
        )}
        <TextInput
          ref={ref}
          {...input}
          secureTextEntry={password && !visible}
          placeholderTextColor={c.text3}
          selectionColor={c.brand}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          onFocus={(ev) => {
            setFocused(true);
            onFocus?.(ev);
          }}
          onBlur={(ev) => {
            setFocused(false);
            onBlur?.(ev);
          }}
          style={[styles.input, { color: c.text }, style]}
        />
        {password && (
          <Pressable onPress={blink} accessibilityRole="button" accessibilityLabel={visible ? "Hide password" : "Show password"} hitSlop={10}>
            <Animated.View style={eye}>
              <Feather name={visible ? "eye-off" : "eye"} size={18} color={c.text3} />
            </Animated.View>
          </Pressable>
        )}
      </Animated.View>
      {note ? (
        <Animated.View key={`${error ? "e" : "h"}:${note}`} entering={settled.current ? noteIn : undefined} exiting={noteOut} layout={reflow} style={styles.note}>
          <Text variant="xs" tone={error ? "danger" : "muted"}>
            {note}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  field: { gap: space[2] },
  labelRow: { alignSelf: "flex-start" },
  control: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: TAP + 12,
    paddingHorizontal: space[5],
    borderRadius: radius.lg,
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 0 },
  },
  input: { flex: 1, fontFamily: FONT.medium, fontSize: 17, paddingVertical: space[3] },
  label: { marginLeft: space[1] },
  note: { transformOrigin: "50% 0%" },
});
