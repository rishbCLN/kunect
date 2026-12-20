// "Make it yours": the vibe swatches and the emoji grid on the profile.
//
// Motion (DESIGN.md, section 5, "Profile pickers"):
// - The choice moves the moment you tap, before the server answers; if saving fails it slides
//   back to what you had.
// - Vibe: the white ring travels to the new swatch like a drop of liquid (useLiquidRect), so it
//   briefly becomes a capsule reaching for its target. The new colour also sends out a soft
//   flood of itself from the swatch.
// - Emoji: the highlight travels the same way across the grid, and the chosen emoji hops into it
//   with squash and stretch: it crouches, springs up tall, lands wide and settles.
// - Reduce Motion: the ring and highlight jump, no flood, no hop.
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { StyleSheet, View, type LayoutRectangle } from "react-native";
import Animated, { Keyframe, ReduceMotion, useReducedMotion } from "react-native-reanimated";
import { useLiquidRect } from "../components/motion/useLiquidRect";
import { PressableScale } from "../components/ui/PressableScale";
import { Text } from "../components/ui/Text";
import { dur, ease, haptic } from "../lib/motion";
import { c, space, VIBE, VIBE_ORDER } from "../lib/theme";
import type { Vibe } from "../lib/types";

/**
 * Shows the choice straight away and falls back if saving fails. `undefined` means "nothing
 * pending" (the emoji choice can legitimately be null, meaning initials).
 */
function useOptimistic<T>(value: T, save: (v: T) => Promise<boolean>) {
  const [pending, setPending] = useState<{ v: T } | undefined>(undefined);
  useEffect(() => {
    if (pending && pending.v === value) setPending(undefined);
  }, [value, pending]);
  const pick = async (v: T) => {
    setPending({ v });
    const ok = await save(v);
    if (!ok) setPending(undefined);
  };
  return [pending ? pending.v : value, pick] as const;
}

/** The new vibe floods out of its swatch. */
const flood = new Keyframe({
  0: { opacity: 0.75, transform: [{ scale: 1 }] },
  100: { opacity: 0, transform: [{ scale: 2.6 }], easing: ease.decelerate },
})
  .duration(dur.slower + 120)
  .reduceMotion(ReduceMotion.System);

export function VibePicker({ value, disabled, onPick }: { value: Vibe; disabled: boolean; onPick: (v: Vibe) => Promise<boolean> }) {
  const reduced = useReducedMotion();
  const [shown, pick] = useOptimistic(value, onPick);
  const [rects, setRects] = useState<Partial<Record<Vibe, LayoutRectangle>>>({});
  const [burst, setBurst] = useState<{ key: Vibe; n: number } | null>(null);
  const ring = useLiquidRect(rects[shown]);
  const at = burst ? rects[burst.key] : undefined;

  return (
    <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Your vibe">
      {at && burst && !reduced && (
        <Animated.View key={burst.n} entering={flood} pointerEvents="none" style={[styles.flood, { left: at.x, top: at.y, width: at.width, height: at.height }]}>
          <LinearGradient colors={[VIBE[burst.key].from, VIBE[burst.key].to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.round]} />
        </Animated.View>
      )}
      {VIBE_ORDER.map((key) => {
        const sw = VIBE[key];
        const selected = shown === key;
        return (
          <PressableScale
            key={key}
            accessibilityRole="radio"
            accessibilityLabel={sw.name}
            accessibilityState={{ checked: selected, disabled }}
            disabled={disabled}
            scaleTo={0.85}
            onLayout={(e) => {
              const r = e.nativeEvent.layout;
              setRects((all) => (all[key]?.x === r.x && all[key]?.y === r.y ? all : { ...all, [key]: r }));
            }}
            onPress={() => {
              if (selected) return;
              haptic.select();
              setBurst((b) => ({ key, n: (b?.n ?? 0) + 1 }));
              pick(key);
            }}
            style={styles.swatch}
          >
            <LinearGradient colors={[sw.from, sw.to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.swatchFill} />
          </PressableScale>
        );
      })}
      <Animated.View pointerEvents="none" style={[styles.ring, ring.style]} />
    </View>
  );
}

/** The chosen emoji hops into its cell: crouch, spring up tall, land wide, settle. */
const hop = new Keyframe({
  0: { transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }] },
  18: { transform: [{ translateY: 2 }, { scaleX: 1.18 }, { scaleY: 0.8 }], easing: ease.decelerate },
  52: { transform: [{ translateY: -12 }, { scaleX: 0.9 }, { scaleY: 1.16 }], easing: ease.decelerate },
  80: { transform: [{ translateY: 1 }, { scaleX: 1.12 }, { scaleY: 0.88 }], easing: ease.accelerate },
  100: { transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }], easing: ease.standard },
})
  .duration(dur.slower)
  .reduceMotion(ReduceMotion.System);

export function EmojiPicker({ value, options, disabled, onPick }: { value: string | null; options: string[]; disabled: boolean; onPick: (e: string | null) => Promise<boolean> }) {
  const [shown, pick] = useOptimistic(value, onPick);
  const [rects, setRects] = useState<Record<string, LayoutRectangle>>({});
  const keyOf = (e: string | null) => e ?? "Aa";
  const highlight = useLiquidRect(rects[keyOf(shown)]);
  const cells: (string | null)[] = [null, ...options];

  return (
    <View style={styles.emojis} accessibilityRole="radiogroup" accessibilityLabel="Your emoji">
      <Animated.View pointerEvents="none" style={[styles.highlight, highlight.style]} />
      {cells.map((e) => {
        const k = keyOf(e);
        const selected = shown === e;
        return (
          <PressableScale
            key={k}
            accessibilityRole="radio"
            accessibilityLabel={e ?? "No emoji, show my initials"}
            accessibilityState={{ checked: selected, disabled }}
            disabled={disabled}
            scaleTo={e ? 0.8 : 0.85}
            tilt={e ? -8 : 0}
            onLayout={(ev) => {
              const r = ev.nativeEvent.layout;
              setRects((all) => (all[k]?.x === r.x && all[k]?.y === r.y ? all : { ...all, [k]: r }));
            }}
            onPress={() => {
              if (selected) return;
              haptic.select();
              pick(e);
            }}
            style={styles.emoji}
          >
            <Animated.View key={selected ? "on" : "off"} entering={selected ? hop : undefined}>
              {e ? (
                <Text variant="lg">{e}</Text>
              ) : (
                <Text variant="xs" weight="heavy">
                  Aa
                </Text>
              )}
            </Animated.View>
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  swatches: { flexDirection: "row", justifyContent: "space-between" },
  swatch: { width: 46, height: 46, borderRadius: 23, padding: 5 },
  swatchFill: { flex: 1, borderRadius: 20 },
  ring: { position: "absolute", borderRadius: 23, borderWidth: 3, borderColor: "#fff" },
  flood: { position: "absolute" },
  round: { borderRadius: 23 },
  emojis: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  emoji: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: c.glass },
  highlight: { position: "absolute", borderRadius: 14, backgroundColor: c.brandSoft, borderWidth: 2, borderColor: c.brand },
});
