// A person: their emoji (or initials) on their vibe's gradient. Optional rings:
// "live" glows and breathes, "swirl" is a slowly turning candy-stripe ring for the profile.
import { LinearGradient } from "expo-linear-gradient";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import { c, initials, VIBE, vibeOf } from "../../lib/theme";
import type { Vibe } from "../../lib/types";
import { Text } from "./Text";

export interface AvatarPerson {
  name: string;
  emoji: string | null;
  vibe: Vibe | null;
}

export type AvatarRing = "none" | "outline" | "live" | "paused" | "swirl";

export function Avatar({ person, size = 56, ring = "none", label }: { person: AvatarPerson; size?: number; ring?: AvatarRing; label?: string }) {
  const v = VIBE[vibeOf(person)];
  const ringWidth = ring === "swirl" ? Math.max(8, size * 0.09) : ring === "none" ? 0 : Math.max(2.5, size * 0.045);
  const gap = ring === "none" ? 0 : ring === "swirl" ? Math.max(4, size * 0.04) : Math.max(2, size * 0.035);
  const inner = size - 2 * (ringWidth + gap);

  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }} accessible accessibilityRole="image" accessibilityLabel={label ?? person.name}>
      {ring === "swirl" && <Swirl size={size} from={v.from} to={v.to} />}
      {(ring === "live" || ring === "outline") && <LinearGradient colors={[v.from, v.to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]} />}
      {ring === "paused" && <View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, backgroundColor: c.warning }]} />}
      {ring !== "none" && <View style={{ position: "absolute", width: size - 2 * ringWidth, height: size - 2 * ringWidth, borderRadius: size, backgroundColor: c.bg }} />}
      {ring === "live" && <Breath size={size} color={v.to} />}
      <LinearGradient colors={[v.from, v.to]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={{ width: inner, height: inner, borderRadius: inner / 2, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        {/* A soft highlight in the top-left, so the disc reads as a glossy sticker, not a flat circle. */}
        <View style={[styles.shine, { width: inner * 0.7, height: inner * 0.45, borderRadius: inner, top: inner * 0.06, left: inner * 0.08 }]} />
        {person.emoji ? (
          <Text style={{ fontSize: inner * 0.5, lineHeight: inner * 0.62 }}>{person.emoji}</Text>
        ) : (
          <Text weight="heavy" style={{ fontSize: inner * 0.36, lineHeight: inner * 0.44, letterSpacing: -inner * 0.02, color: v.ink }}>
            {initials(person.name)}
          </Text>
        )}
      </LinearGradient>
    </View>
  );
}

/** A soft glow that swells and fades behind a live avatar. */
function Breath({ size, color }: { size: number; color: string }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduced) t.value = withRepeat(withTiming(1, { duration: 2200, easing: Easing.out(Easing.quad) }), -1, false);
  }, [reduced, t]);
  const style = useAnimatedStyle(() => ({ opacity: 0.45 * (1 - t.value), transform: [{ scale: 1 + 0.28 * t.value }] }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: size, borderWidth: 2, borderColor: color }, style]} />;
}

/** A pinwheel of curved stripes in the person's two colors, turning slowly. */
function Swirl({ size, from, to }: { size: number; from: string; to: string }) {
  const reduced = useReducedMotion();
  const spin = useSharedValue(0);
  useEffect(() => {
    if (!reduced) spin.value = withRepeat(withTiming(1, { duration: 16000, easing: Easing.linear }), -1, false);
  }, [reduced, spin]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }] }));

  const blades = 14;
  const R = 50;
  const paths: string[] = [];
  for (let i = 0; i < blades; i++) {
    const a0 = (i / blades) * Math.PI * 2;
    const a1 = ((i + 0.5) / blades) * Math.PI * 2;
    const bend = 0.9; // how far each stripe curls
    const p = (a: number, r: number) => `${(50 + r * Math.cos(a)).toFixed(2)} ${(50 + r * Math.sin(a)).toFixed(2)}`;
    paths.push(`M50 50 Q${p(a0 + bend, R * 0.6)} ${p(a0 + bend * 1.2, R * 1.3)} L${p(a1 + bend * 1.2, R * 1.3)} Q${p(a1 + bend, R * 0.6)} 50 50 Z`);
  }
  return (
    // The stripes are drawn once and the whole layer turns, so each frame is only a rotation
    // of a cached bitmap on the GPU (rasterised on iOS, a hardware texture on Android).
    <Animated.View
      shouldRasterizeIOS
      renderToHardwareTextureAndroid
      style={[StyleSheet.absoluteFill, styles.layer, { borderRadius: size / 2, overflow: "hidden" }, style]}
    >
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path d="M50 0 A50 50 0 1 1 49.99 0 Z" fill={to} />
        {paths.map((d, i) => (
          <Path key={i} d={d} fill={from} />
        ))}
      </Svg>
      <View style={[StyleSheet.absoluteFill, { borderRadius: size, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.35)" }]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { willChange: "transform" } as object,
  shine: { position: "absolute", backgroundColor: "rgba(255,255,255,0.22)", transform: [{ rotate: "-18deg" }] },
});
