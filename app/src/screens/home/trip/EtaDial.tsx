// "There in about…": a ruler she scrubs with her thumb instead of a row of chips.
//
// The ruler slides under a fixed lime needle; the minute under the needle is the answer. It
// follows the finger 1:1, a flick carries on with the finger's speed and then settles on the
// nearest 5 minutes on a spring, and each 5-minute mark that passes under the needle ticks the
// haptic, like a watch crown. Past either end it rubber-bands. Kunect's own estimate sits on the
// ruler as a small "est." marker, so she can see how far from it she has dragged. Above it, the
// minutes roll like a departures board and the arrival time follows.
// Reduce Motion: no throw; it snaps straight to the mark.
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { Ticker } from "../../../components/motion/Numbers";
import { Text } from "../../../components/ui/Text";
import { haptic, rubber, springs } from "../../../lib/motion";
import { c, radius, space } from "../../../lib/theme";

const MIN = 5;
const MAX = 240;
const PX = 9; // points per minute
const SNAP = 5;

const toX = (m: number) => -(m - MIN) * PX;
const toMinutes = (x: number) => {
  "worklet";
  return MIN - x / PX;
};

function arrival(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

const label = (m: number) => (m < 60 ? `${m}` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`);

export function EtaDial({ value, estimate, onChange }: { value: number; estimate: number | null; onChange: (m: number) => void }) {
  const reduced = useReducedMotion();
  const [width, setWidth] = useState(0);
  const x = useSharedValue(toX(value));
  const start = useSharedValue(0);
  const dragging = useSharedValue(0);
  const [shown, setShown] = useState(value);

  // A new value from outside (a new estimate when she changes how she travels) glides in.
  useEffect(() => {
    if (!dragging.value) x.value = reduced ? toX(value) : withSpring(toX(value), springs.gentle);
    setShown(value);
  }, [value, reduced, x, dragging]);

  // Each 5-minute mark crossing the needle: a haptic tick, and the numbers above follow.
  useAnimatedReaction(
    () => Math.round(Math.min(MAX, Math.max(MIN, toMinutes(x.value)))),
    (m, prev) => {
      if (prev == null || m === prev) return;
      runOnJS(setShown)(m);
      if (dragging.value && Math.floor(m / SNAP) !== Math.floor(prev / SNAP)) runOnJS(haptic.select)();
    },
  );

  const pan = Gesture.Pan()
    .activeOffsetX([-6, 6])
    .failOffsetY([-14, 14])
    .onBegin(() => {
      start.value = x.value;
      dragging.value = 1;
    })
    .onUpdate((e) => {
      const raw = start.value + e.translationX;
      const lo = toX(MAX);
      const hi = toX(MIN);
      x.value = raw > hi ? hi + rubber(raw - hi, 40, 300) : raw < lo ? lo + rubber(raw - lo, 40, 300) : raw;
    })
    .onEnd((e) => {
      // Throw: where the flick would carry it, then the nearest 5 minutes.
      const projected = toMinutes(x.value + (reduced ? 0 : e.velocityX * 0.18));
      const m = Math.min(MAX, Math.max(MIN, Math.round(projected / SNAP) * SNAP));
      x.value = withSpring(toX(m), { ...springs.snappy, velocity: reduced ? 0 : e.velocityX });
      runOnJS(onChange)(m);
    })
    .onFinalize(() => {
      dragging.value = 0;
    });

  const ruler = useAnimatedStyle(() => ({ transform: [{ translateX: x.value + width / 2 }] }));
  const ticks = useMemo(
    () =>
      Array.from({ length: MAX - MIN + 1 }, (_, i) => {
        const m = MIN + i;
        const major = m % 15 === 0;
        const mid = m % 5 === 0;
        return (
          <View key={m} style={[styles.tick, { left: i * PX }, major ? styles.major : mid ? styles.mid : null]}>
            {major && (
              <Text variant="xs" weight="semibold" tone="muted" style={styles.tickLabel}>
                {label(m)}
              </Text>
            )}
          </View>
        );
      }),
    [],
  );

  const minutes = Math.round(shown);
  const big = minutes < 60 ? String(minutes) : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
  return (
    <View>
      <View style={styles.readout}>
        <Ticker value={big} charWidth={22} height={46} weight="heavy" style={styles.big} />
        <Text variant="md" weight="bold" style={styles.unit}>
          {minutes < 60 ? "min" : "h"}
        </Text>
        <Text variant="sm" tone="secondary" serif style={styles.by}>
          {`there by ${arrival(minutes)}`}
        </Text>
      </View>
      <GestureDetector gesture={pan}>
        <View
          style={styles.track}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`There in about ${minutes} minutes`}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) => {
            const next = Math.min(MAX, Math.max(MIN, value + (e.nativeEvent.actionName === "increment" ? SNAP : -SNAP)));
            onChange(next);
          }}
        >
          <Animated.View style={[styles.ruler, ruler]}>
            {ticks}
            {estimate != null && (
              <View style={[styles.est, { left: (estimate - MIN) * PX - 14 }]}>
                <Text variant="xs" weight="bold" tone="brand">
                  est.
                </Text>
                <View style={styles.estDot} />
              </View>
            )}
          </Animated.View>
          <LinearGradient pointerEvents="none" colors={[c.surface, "rgba(23,21,30,0)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.fade, { left: 0 }]} />
          <LinearGradient pointerEvents="none" colors={["rgba(23,21,30,0)", c.surface]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.fade, { right: 0 }]} />
          <View pointerEvents="none" style={styles.needle} />
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  readout: { flexDirection: "row", alignItems: "flex-end", gap: space[1], marginBottom: space[2] },
  big: { fontSize: 40, lineHeight: 46, color: c.text },
  unit: { marginBottom: 7 },
  by: { marginLeft: "auto", marginBottom: 8 },
  track: { height: 64, borderRadius: radius.lg, backgroundColor: c.surface, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  ruler: { position: "absolute", top: 0, bottom: 0, left: 0 },
  tick: { position: "absolute", bottom: 10, width: 2, height: 10, marginLeft: -1, borderRadius: 1, backgroundColor: c.borderStrong },
  mid: { height: 18, backgroundColor: c.text3 },
  major: { height: 26, backgroundColor: c.text2 },
  tickLabel: { position: "absolute", top: -22, width: 40, left: -19, textAlign: "center" },
  est: { position: "absolute", top: 4, width: 28, alignItems: "center" },
  estDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: c.brand, marginTop: 1 },
  fade: { position: "absolute", top: 0, bottom: 0, width: 44 },
  needle: { position: "absolute", left: "50%", marginLeft: -1.5, top: 24, bottom: 6, width: 3, borderRadius: 2, backgroundColor: c.lime, shadowColor: c.lime, shadowOpacity: 0.8, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
});
