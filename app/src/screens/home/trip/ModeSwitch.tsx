// How she's travelling: Walk, Cab or Auto. A white block travels between the three like a drop
// of liquid (useLiquidRect, the same physics as the interval picker), carrying a dark copy of
// the labels clipped to its shape, so each label turns dark exactly where the block passes.
// The icon of the chosen mode does a small action of its own as the block lands: the walker
// steps, the cab and auto lurch forward and settle on their springs.
import { useEffect, useState } from "react";
import { StyleSheet, View, type LayoutRectangle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { useLiquidRect } from "../../../components/motion/useLiquidRect";
import { PressableScale } from "../../../components/ui/PressableScale";
import { Text } from "../../../components/ui/Text";
import { haptic, springs } from "../../../lib/motion";
import { c, radius, space } from "../../../lib/theme";
import type { TripMode } from "../../../lib/types";

export const MODE_LOOK: Record<TripMode, { emoji: string; label: string }> = {
  walk: { emoji: "🚶", label: "Walk" },
  cab: { emoji: "🚕", label: "Cab" },
  auto: { emoji: "🛺", label: "Auto" },
};
const MODES: TripMode[] = ["walk", "cab", "auto"];

function ModeLabel({ mode, dark, active }: { mode: TripMode; dark?: boolean; active: boolean }) {
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const r = useSharedValue(0);
  useEffect(() => {
    if (!active || reduced || dark) return;
    // Walking: two quick steps. Wheels: a lurch forward, then the suspension settles.
    if (mode === "walk") {
      r.value = withSequence(withTiming(-10, { duration: 90 }), withTiming(10, { duration: 120 }), withSpring(0, springs.bouncy));
    } else {
      x.value = withSequence(withTiming(5, { duration: 110 }), withSpring(0, springs.bouncy));
      r.value = withSequence(withTiming(-6, { duration: 110 }), withSpring(0, springs.bouncy));
    }
  }, [active, mode, reduced, dark, x, r]);
  const move = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { rotate: `${r.value}deg` }] }));
  return (
    <View style={styles.label}>
      <Animated.Text style={[styles.emoji, move]}>{MODE_LOOK[mode].emoji}</Animated.Text>
      <Text variant="sm" weight="bold" style={{ color: dark ? c.onLime : c.text }}>
        {MODE_LOOK[mode].label}
      </Text>
    </View>
  );
}

export function ModeSwitch({ value, onChange }: { value: TripMode; onChange: (m: TripMode) => void }) {
  const [rects, setRects] = useState<Partial<Record<TripMode, LayoutRectangle>>>({});
  const { style: box, left, top } = useLiquidRect(rects[value], 0);
  const copy = useAnimatedStyle(() => ({ transform: [{ translateX: -left.value }, { translateY: -top.value }] }));
  return (
    <View style={styles.track} accessibilityRole="radiogroup" accessibilityLabel="How you're travelling">
      {MODES.map((m) => (
        // Measured on a plain wrapper: its frame is relative to the track on every platform.
        <View
          key={m}
          style={styles.slot}
          onLayout={(e) => {
            const l = e.nativeEvent.layout;
            setRects((all) => (all[m]?.x === l.x && all[m]?.y === l.y && all[m]?.width === l.width ? all : { ...all, [m]: l }));
          }}
        >
          <PressableScale
            style={styles.cell}
            scaleTo={0.94}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === m }}
            accessibilityLabel={MODE_LOOK[m].label}
            onPress={() => {
              if (m === value) return;
              haptic.select();
              onChange(m);
            }}
          >
            <ModeLabel mode={m} active={value === m} />
          </PressableScale>
        </View>
      ))}
      <Animated.View pointerEvents="none" style={[styles.block, box]}>
        <Animated.View style={[StyleSheet.absoluteFill, copy]}>
          {MODES.map((m) => {
            const at = rects[m];
            return at ? (
              <View key={m} style={[styles.copyCell, { left: at.x, top: at.y, width: at.width, height: at.height }]}>
                <ModeLabel mode={m} dark active={false} />
              </View>
            ) : null;
          })}
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: "row", padding: 4, borderRadius: radius.full, backgroundColor: c.glass, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  slot: { flex: 1 },
  cell: { height: 48, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  label: { flexDirection: "row", alignItems: "center", gap: space[2] },
  emoji: { fontSize: 20, lineHeight: 24 },
  block: { position: "absolute", borderRadius: radius.full, backgroundColor: c.lime, overflow: "hidden" },
  copyCell: { position: "absolute", alignItems: "center", justifyContent: "center" },
});
