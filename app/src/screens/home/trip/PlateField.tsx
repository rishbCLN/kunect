// The number plate, typed onto a plate. It looks like India's high-security plates (white, a
// thin black edge, the blue IND strip on the left) so it reads as "the car's plate" at a glance.
//
// Motion: each character drops onto the plate and lands with a little overshoot, and the plate
// sorts what she types into the painted groups as she goes (BR · 01 · AB · 1234): the gaps open
// on a spring between groups, so the plate lays itself out under her thumb. When the plate is
// whole and valid, a light sweeps across it like the reflective film catching a headlight, and a
// lime tick stamps down. Backspace lets characters fall off. Reduce Motion: no drop or sweep.
import { useEffect, useRef, type ComponentRef } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import Animated, {
  Easing,
  FadeOutDown,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type EntryExitAnimationFunction,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { Feather } from "@expo/vector-icons";
import { Text } from "../../../components/ui/Text";
import { dur, haptic, springs } from "../../../lib/motion";
import { c, FONT, radius, space } from "../../../lib/theme";
import { readPlate } from "../../../lib/trip";

const PLATE_INK = "#111014";
const IND_BLUE = "#1F4FB8";

/** A character falls onto the plate from above and lands with a small bounce. */
const drop: EntryExitAnimationFunction = () => {
  "worklet";
  return {
    initialValues: { opacity: 0, transform: [{ translateY: -18 }, { scale: 1.35 }] },
    animations: {
      opacity: withTiming(1, { duration: dur.fast }),
      transform: [{ translateY: withSpring(0, springs.bouncy) }, { scale: withSpring(1, springs.bouncy) }],
    },
  };
};

function Glyph({ ch }: { ch: string }) {
  const reduced = useReducedMotion();
  return (
    <Animated.Text
      entering={reduced ? undefined : drop}
      exiting={FadeOutDown.duration(dur.fast).reduceMotion(ReduceMotion.System)}
      style={styles.glyph}
    >
      {ch}
    </Animated.Text>
  );
}

/** A group of characters with the gap after it opening on a spring once it has a neighbour. */
function Group({ chars, gap }: { chars: string; gap: boolean }) {
  const w = useSharedValue(0);
  useEffect(() => {
    w.value = withSpring(gap ? 12 : 0, springs.snappy);
  }, [gap, w]);
  const spacer = useAnimatedStyle(() => ({ width: w.value }));
  return (
    <View style={styles.group}>
      {chars.split("").map((ch, i) => (
        <Glyph key={`${i}-${ch}`} ch={ch} />
      ))}
      <Animated.View style={spacer} />
    </View>
  );
}

export function PlateField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string | null }) {
  const reduced = useReducedMotion();
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const { groups, valid, clean } = readPlate(value);
  const sweep = useSharedValue(0);
  const stamp = useSharedValue(valid ? 1 : 0);
  const shake = useSharedValue(0);
  const wasValid = useRef(valid);

  useEffect(() => {
    if (valid && !wasValid.current) {
      haptic.success();
      if (!reduced) sweep.value = withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) }));
      stamp.value = withSequence(withTiming(0, { duration: 0 }), withSpring(1, springs.bouncy));
    } else if (!valid) {
      stamp.value = withTiming(0, { duration: dur.fast });
    }
    wasValid.current = valid;
  }, [valid, reduced, sweep, stamp]);

  useEffect(() => {
    if (error && !reduced) shake.value = withSequence(...[1, -1, 0.6, -0.6, 0].map((x) => withTiming(x, { duration: 55 })));
  }, [error, reduced, shake]);

  const sheen = useAnimatedStyle(() => ({
    opacity: interpolate(sweep.value, [0, 0.15, 0.85, 1], [0, 1, 1, 0]),
    transform: [{ translateX: interpolate(sweep.value, [0, 1], [-120, 360]) }, { rotate: "18deg" }],
  }));
  const tick = useAnimatedStyle(() => ({ opacity: stamp.value, transform: [{ scale: interpolate(stamp.value, [0, 1], [1.8, 1]) }, { rotate: `${interpolate(stamp.value, [0, 1], [-30, 0])}deg` }] }));
  const plateShake = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value * 8 }] }));

  return (
    <View>
      <Pressable onPress={() => input.current?.focus()} accessibilityRole="none">
        <Animated.View style={[styles.plate, error ? styles.plateError : null, plateShake]}>
          <View style={styles.ind}>
            <Text style={styles.indText}>IND</Text>
          </View>
          <View style={styles.chars}>
            {clean.length === 0 ? (
              <Text style={styles.placeholder}>BR 01 AB 1234</Text>
            ) : (
              groups.map((g, i) => <Group key={i} chars={g} gap={i < groups.length - 1} />)
            )}
          </View>
          <Animated.View style={[styles.tick, tick]}>
            <Feather name="check" size={14} color={c.onLime} />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.sheen, sheen]}>
            <LinearGradient colors={["rgba(255,255,255,0)", "rgba(255,255,255,0.85)", "rgba(255,255,255,0)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
          <TextInput
            ref={input}
            value={clean}
            onChangeText={(t) => onChange(t.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11))}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            maxLength={14}
            caretHidden
            style={styles.hidden}
            accessibilityLabel="Number plate"
            accessibilityHint="Type the cab or auto's number plate, like BR 01 AB 1234"
          />
        </Animated.View>
      </Pressable>
      {error ? (
        <Text variant="xs" tone="danger" style={styles.note}>
          {error}
        </Text>
      ) : (
        <Text variant="xs" tone="muted" style={styles.note}>
          {valid ? "Your partner sees this plate with your trip." : "Optional. Look at the plate before you get in."}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  plate: {
    height: 64,
    borderRadius: radius.sm,
    backgroundColor: "#F7F6F2",
    borderWidth: 2.5,
    borderColor: PLATE_INK,
    flexDirection: "row",
    alignItems: "center",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  plateError: { borderColor: c.danger },
  ind: { width: 30, alignSelf: "stretch", backgroundColor: IND_BLUE, alignItems: "center", justifyContent: "flex-end", paddingBottom: 6 },
  indText: { color: "#FFFFFF", fontFamily: FONT.bold, fontSize: 10, letterSpacing: 0.5 },
  chars: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", paddingRight: 28 },
  group: { flexDirection: "row", alignItems: "center" },
  glyph: { fontFamily: FONT.mono, fontSize: 28, lineHeight: 34, color: PLATE_INK, letterSpacing: 1 },
  placeholder: { fontFamily: FONT.mono, fontSize: 24, color: "rgba(17,16,20,0.22)", letterSpacing: 1 },
  tick: { position: "absolute", right: 10, width: 22, height: 22, borderRadius: 11, backgroundColor: c.lime, alignItems: "center", justifyContent: "center" },
  sheen: { position: "absolute", top: -30, bottom: -30, width: 60 },
  hidden: { ...StyleSheet.absoluteFill, opacity: 0.011, color: "transparent" },
  note: { marginTop: space[2], marginLeft: space[1] },
});
