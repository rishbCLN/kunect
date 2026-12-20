// The curtain between big app states (signing in, signing out). A disc grows out of the exact
// spot you tapped until it covers the screen; the screens swap underneath while it's covered;
// then the disc dissolves, swelling slightly as it fades, while the new screen settles in.
//
// Signing in uses the loud brand gradient (you're in); signing out uses the plain background
// (calm, nothing to celebrate). Without a recent tap (a session that expired on its own) it
// grows from the middle of the screen. With Reduce Motion there is no disc: the swap is a fade.
import { LinearGradient } from "expo-linear-gradient";
import { useEffect } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { dur, ease, springs } from "../../lib/motion";
import { BRAND_GRADIENT, c } from "../../lib/theme";
import { Grain } from "../ui/Texture";
import { lastTap } from "./usePressPhysics";

export type WipeTone = "brand" | "plain";

export function Wipe({ run, tone, onCovered }: { run: number; tone: WipeTone; onCovered: () => void }) {
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const grow = useSharedValue(0);
  const fade = useSharedValue(0);
  const at = useSharedValue({ x: width / 2, y: height / 2 });

  useEffect(() => {
    if (!run) return;
    if (reduced) {
      onCovered();
      return;
    }
    // Use the last tap if it was just now; otherwise the middle of the screen.
    const tap = lastTap.value;
    const fresh = tap.x >= 0 && Date.now() - tap.t < 4000;
    at.value = fresh ? { x: tap.x, y: tap.y } : { x: width / 2, y: height / 2 };
    fade.value = 0;
    grow.value = 0;
    grow.value = withSpring(1, { ...springs.gentle, stiffness: 150, overshootClamping: true }, (done) => {
      if (!done) return;
      runOnJS(onCovered)();
      fade.value = withTiming(1, { duration: dur.slower, easing: ease.decelerate });
    });
  }, [run]);

  // The disc's radius has to reach the farthest corner from where it starts.
  const disc = useAnimatedStyle(() => {
    const { x, y } = at.value;
    const r = Math.hypot(Math.max(x, width - x), Math.max(y, height - y)) + 8;
    const size = r * 2;
    const shown = grow.value > 0 && fade.value < 1;
    return {
      opacity: shown ? 1 - fade.value : 0,
      width: size,
      height: size,
      borderRadius: r,
      left: x - r,
      top: y - r,
      transform: [{ scale: Math.max(0.001, grow.value) * (1 + 0.08 * fade.value) }],
    };
  });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[styles.disc, disc]}>
        {tone === "brand" ? (
          <>
            <LinearGradient colors={BRAND_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <Grain opacity={0.5} />
          </>
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }]} />
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({ disc: { position: "absolute", overflow: "hidden" } });
