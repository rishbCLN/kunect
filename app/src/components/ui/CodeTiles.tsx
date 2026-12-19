// Your invite code as a row of candy-colored tiles, each sitting at its own slight angle, like
// letters cut out and stuck down.
//
// Motion (DESIGN.md, section 5, "Code tiles"): the tiles are dealt. They start as one small,
// messy stack in the middle of the row and fly out to their places one after another, left to
// right, each turning from its angle in the stack to its resting tilt and landing with a bounce.
// A new code deals again. With Reduce Motion they simply fade in where they sit.
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import { dur, springs } from "../../lib/motion";
import { radius, space, VIBE, VIBE_ORDER } from "../../lib/theme";
import { Text } from "./Text";

const TILT = [-6, 4, -3, 6, -5, 3];
/** Each tile's angle while it waits in the stack. */
const STACKED = [-14, 9, -5, 12, -9, 4];
const DEAL = 70;

function Tile({ ch, i, rowW, deal }: { ch: string; i: number; rowW: number; deal: number }) {
  const reduced = useReducedMotion();
  const v = VIBE[VIBE_ORDER[i % VIBE_ORDER.length]];
  const [box, setBox] = useState<{ x: number; width: number } | null>(null);
  const toCenter = box && rowW > 0 ? rowW / 2 - (box.x + box.width / 2) : null;
  const p = useSharedValue(0); // 0 = in the stack, 1 = in its place
  const dx = useSharedValue(0);
  const ready = useSharedValue(0); // hidden until it knows where the stack is

  useEffect(() => {
    if (rowW <= 0 || toCenter === null) return;
    dx.value = toCenter;
    ready.value = 1;
    p.value = 0;
    p.value = reduced ? withTiming(1, { duration: dur.base }) : withDelay(140 + i * DEAL, withSpring(1, { ...springs.bouncy, damping: 13 }));
  }, [deal, rowW, toCenter, reduced, i, p, dx, ready]);

  const style = useAnimatedStyle(() => {
    if (reduced) return { opacity: p.value * ready.value };
    const q = p.value;
    return {
      opacity: ready.value * interpolate(q, [0, 0.05], [0.92, 1], Extrapolation.CLAMP),
      transform: [
        { translateX: dx.value * (1 - q) },
        { translateY: -6 * Math.sin(Math.PI * Math.min(1, q)) },
        { rotate: `${STACKED[i % STACKED.length] * (1 - q) + TILT[i % TILT.length] * q}deg` },
        { scale: 0.72 + 0.28 * q },
      ],
    };
  });

  return (
    <View
      style={[styles.slot, { zIndex: 10 - i }]}
      onLayout={(e: LayoutChangeEvent) => {
        const { x, width } = e.nativeEvent.layout;
        setBox({ x, width });
      }}
    >
      <Animated.View style={[styles.tile, style]}>
        <LinearGradient colors={[v.from, v.to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.round]} />
        <Text mono style={[styles.char, { color: v.ink }]}>
          {ch}
        </Text>
      </Animated.View>
    </View>
  );
}

export function CodeTiles({ code }: { code: string }) {
  const [rowW, setRowW] = useState(0);
  const [deal, setDeal] = useState(0);
  useEffect(() => setDeal((d) => d + 1), [code]);
  return (
    <View
      style={styles.row}
      onLayout={(e: LayoutChangeEvent) => setRowW(e.nativeEvent.layout.width)}
      accessible
      accessibilityLabel={`Your invite code: ${code.split("").join(" ")}`}
    >
      {code.split("").map((ch, i) => (
        <Tile key={i} ch={ch} i={i} rowW={rowW} deal={deal} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space[2], justifyContent: "center" },
  slot: { flex: 1, maxWidth: 54 },
  tile: {
    aspectRatio: 0.82,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  round: { borderRadius: radius.md },
  char: { fontSize: 26, lineHeight: 32 },
});
