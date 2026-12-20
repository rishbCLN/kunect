// The soft round light that blooms under a finger (see usePressPhysics). It is drawn once at
// LIGHT_SIZE; only its transform and opacity animate, so it costs nothing per frame.
import { useMemo } from "react";
import { StyleSheet } from "react-native";
import Animated, { type AnimatedStyle } from "react-native-reanimated";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";
import type { ViewStyle } from "react-native";
import { LIGHT_SIZE } from "./usePressPhysics";

let next = 0;

export function Light({ color, strength }: { color: string; strength: number }) {
  // A unique gradient id per instance: on the web, ids share one document.
  const id = useMemo(() => `kl${(next = (next + 1) % 1e6)}`, []);
  return (
    <Svg width={LIGHT_SIZE} height={LIGHT_SIZE}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={color} stopOpacity={strength} />
          <Stop offset="0.45" stopColor={color} stopOpacity={strength * 0.45} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={LIGHT_SIZE / 2} cy={LIGHT_SIZE / 2} r={LIGHT_SIZE / 2} fill={`url(#${id})`} />
    </Svg>
  );
}

/** The light positioned by usePressPhysics, ready to drop inside a clipped layer. */
export function TouchLight({ style, color = "#FFFFFF", strength = 0.16 }: { style: AnimatedStyle<ViewStyle>; color?: string; strength?: number }) {
  return (
    <Animated.View pointerEvents="none" style={[styles.light, style]}>
      <Light color={color} strength={strength} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  light: { position: "absolute", left: 0, top: 0, width: LIGHT_SIZE, height: LIGHT_SIZE },
});
