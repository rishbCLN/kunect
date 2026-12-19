// Numbers that move like numbers: a ticker whose digits roll when they change (countdowns),
// and a count-up for totals that appear (check-ins, days together).
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View, type StyleProp, type TextStyle } from "react-native";
import Animated, { Easing, FadeInDown, FadeInUp, FadeOutDown, FadeOutUp, ReduceMotion, useReducedMotion } from "react-native-reanimated";
import { dur } from "../../lib/motion";
import { Text, type KTextProps } from "../ui/Text";

/**
 * Each character sits in its own slot; when it changes, the old one slides out and the new one
 * slides in (down for a countdown, up for a count that grows), like a departures board.
 */
export function Ticker({
  value,
  direction = "down",
  style,
  charWidth,
  height,
  ...text
}: KTextProps & { value: string; direction?: "up" | "down"; charWidth: number; height: number; style?: StyleProp<TextStyle> }) {
  const chars = value.split("");
  const enterAnim = (direction === "down" ? FadeInDown : FadeInUp).duration(dur.base).easing(Easing.out(Easing.cubic)).reduceMotion(ReduceMotion.System);
  const exitAnim = (direction === "down" ? FadeOutDown : FadeOutUp).duration(dur.fast).reduceMotion(ReduceMotion.System);
  return (
    <View style={styles.row} accessible accessibilityLabel={value}>
      {chars.map((ch, i) => {
        // Punctuation (":" ".") keeps a narrower slot and never animates.
        const narrow = !/[0-9a-z]/i.test(ch);
        const slot = narrow ? charWidth * 0.5 : charWidth;
        return (
          <View key={`${chars.length}-${i}`} style={[styles.slot, { width: slot, height }]}>
            {/* The glyph box is always a full character wide and centred on the slot, so a
                narrow slot (":") trims both sides evenly instead of pushing the glyph right. */}
            <Animated.View
              key={ch}
              entering={narrow ? undefined : enterAnim}
              exiting={narrow ? undefined : exitAnim}
              style={[styles.abs, { left: (slot - charWidth) / 2, width: charWidth }]}
            >
              <Text {...text} style={[style, styles.center]}>
                {ch}
              </Text>
            </Animated.View>
          </View>
        );
      })}
    </View>
  );
}

/** Counts up from 0 (or from the last value) to `value` with an ease-out, then settles. */
export function CountUp({ value, duration = 700, delay = 0, ...text }: KTextProps & { value: number; duration?: number; delay?: number }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  const from = useRef(reduced ? value : 0);
  useEffect(() => {
    if (reduced) {
      setShown(value);
      return;
    }
    const start = from.current;
    let raf = 0;
    let t0 = 0;
    const tick = (t: number) => {
      if (!t0) t0 = t;
      const p = Math.min(1, Math.max(0, (t - t0 - delay) / duration));
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(start + (value - start) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration, delay, reduced]);
  return (
    <Text {...text} accessibilityLabel={String(value)}>
      {String(shown)}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row" },
  slot: { overflow: "hidden" },
  abs: { position: "absolute", top: 0, bottom: 0 },
  center: { textAlign: "center" },
});
