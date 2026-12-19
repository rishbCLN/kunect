// Pill buttons. "primary" is the brand gradient, "lime" is the loud acid one for the single
// most important yes on a screen, "glass" sits quietly on any background.
//
// Motion (DESIGN.md, section 5, "Button"):
// - Press: usePressPhysics. The pill sinks and tips toward the finger, a light blooms where you
//   touch and follows you, and a tap that counts spreads that light across the pill. Its glow
//   tightens as it sinks, so it reads as pressed *into* the surface, not just shrunk.
// - Busy: the pill contracts into a circle around its centre (the footprint never changes, so
//   nothing around it jumps), the label lifts away, and an arc spinner in the label's colour
//   breathes as it turns. When the work ends the circle opens back out and the label returns.
// - Ready: when a loud button goes from disabled to enabled (the code is complete, the form is
//   valid), it charges up once: it brightens, a light swells from its centre and it gives a small
//   pop. It tells you "now you can", without a toast or a message.
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef } from "react";
import { Pressable, StyleSheet, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  FadeOut,
  interpolate,
  ReduceMotion,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";
import { dur, ease, haptic, springs } from "../../lib/motion";
import { BRAND, BRAND_GRADIENT, c, radius, space } from "../../lib/theme";
import { LIGHT_SIZE, usePressPhysics } from "../motion/usePressPhysics";
import { Text } from "./Text";

type Variant = "primary" | "lime" | "glass" | "ghost" | "danger" | "light";
type Size = "sm" | "md" | "lg";
type IconName = keyof typeof Feather.glyphMap;

export interface ButtonProps {
  children: string;
  onPress?: (e: GestureResponderEvent) => void;
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  /** An emoji in place of an icon. */
  emoji?: string;
  iconRight?: IconName;
  loading?: boolean;
  disabled?: boolean;
  block?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityHint?: string;
}

const HEIGHT: Record<Size, number> = { sm: 38, md: 48, lg: 58 };

const FG: Record<Variant, string> = { primary: c.onBrand, lime: c.onLime, glass: c.text, ghost: c.text2, danger: c.danger, light: "#14111A" };
const BG: Record<Variant, string> = { primary: "transparent", lime: c.lime, glass: c.glassStrong, ghost: "transparent", danger: c.dangerSoft, light: "#FFFFFF" };
/** The touch light: white on dark and saturated pills, a violet tint where white wouldn't show. */
const LIGHT: Record<Variant, { color: string; strength: number }> = {
  primary: { color: "#FFFFFF", strength: 0.42 },
  lime: { color: "#FFFFFF", strength: 0.6 },
  glass: { color: "#FFFFFF", strength: 0.16 },
  ghost: { color: "#FFFFFF", strength: 0.1 },
  danger: { color: c.danger, strength: 0.3 },
  light: { color: BRAND.violet, strength: 0.16 },
};
/** Resting glow under the loud pills; it tightens as the pill is pressed in. */
const GLOW: Partial<Record<Variant, { color: string; opacity: number; radius: number; y: number; elevation: number }>> = {
  primary: { color: BRAND.rose, opacity: 0.45, radius: 18, y: 8, elevation: 8 },
  lime: { color: c.lime, opacity: 0.3, radius: 16, y: 6, elevation: 6 },
};

export function Button({ children, onPress, variant = "glass", size = "md", icon, emoji, iconRight, loading, disabled, block, style, accessibilityHint }: ButtonProps) {
  const reduced = useReducedMotion();
  const off = !!disabled || !!loading;
  const fg = FG[variant];
  const loud = variant === "primary" || variant === "lime";
  const glow = GLOW[variant];
  const h = HEIGHT[size];
  const iconSize = size === "sm" ? 15 : 18;

  // Ready-up: a small pop driven here, layered on top of the press scale.
  const pop = useSharedValue(0);
  const charge = useSharedValue(0);
  const physics = usePressPhysics({ enabled: !off, boost: pop });

  // 1 = interactive. Disabled pills dim; a busy one stays bright, because it's doing something.
  const live = useSharedValue(disabled && !loading ? 0 : 1);
  const wasDisabled = useRef(!!disabled);
  useEffect(() => {
    const dimmed = !!disabled && !loading;
    live.value = withTiming(dimmed ? 0 : 1, { duration: dur.base, easing: ease.standard });
    if (wasDisabled.current && !disabled && !loading && loud && !reduced) {
      pop.value = withSequence(withTiming(0.035, { duration: dur.fast, easing: ease.decelerate }), withSpring(0, springs.bouncy));
      charge.value = 0;
      charge.value = withTiming(1, { duration: dur.slower + 160, easing: ease.decelerate });
    }
    wasDisabled.current = !!disabled;
  }, [disabled, loading, loud, reduced, live, pop, charge]);

  // Busy: 0 = label, 1 = circle with spinner. A clamped spring so the circle lands without wobble.
  const busy = useSharedValue(loading ? 1 : 0);
  useEffect(() => {
    busy.value = withSpring(loading ? 1 : 0, { ...springs.snappy, overshootClamping: true });
  }, [loading, busy]);

  const body = useAnimatedStyle(() => {
    const inset = busy.value * Math.max(0, (physics.width.value - h) / 2);
    return { left: inset, right: inset };
  });
  const shadow = useAnimatedStyle(() => {
    if (!glow) return {};
    const d = physics.depth.value;
    return {
      shadowOpacity: glow.opacity * (1 - 0.45 * d) * live.value,
      shadowRadius: glow.radius - glow.radius * 0.55 * d,
      shadowOffset: { width: 0, height: glow.y - glow.y * 0.65 * d },
      elevation: (glow.elevation - glow.elevation * 0.6 * d) * live.value,
    };
  });
  const dim = useAnimatedStyle(() => ({ opacity: 0.4 + 0.6 * live.value }));
  const label = useAnimatedStyle(() => ({
    opacity: interpolate(busy.value, [0, 0.45], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: -6 * busy.value }, { scale: 1 - 0.12 * busy.value }],
  }));
  const spin = useAnimatedStyle(() => ({
    opacity: interpolate(busy.value, [0.45, 1], [0, 1], Extrapolation.CLAMP),
    transform: [{ scale: 0.6 + 0.4 * busy.value }],
  }));
  const chargeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(charge.value, [0, 0.25, 1], [0, 0.9, 0]),
    transform: [{ scale: interpolate(charge.value, [0, 1], [0.3, 3.2]) }],
  }));

  const tint = LIGHT[variant];
  return (
    <GestureDetector gesture={physics.gesture}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={children}
        accessibilityHint={accessibilityHint}
        accessibilityState={{ disabled: off, busy: !!loading }}
        disabled={off}
        onLayout={physics.onLayout}
        onPress={(e) => {
          if (loud) haptic.firm();
          else haptic.tap();
          onPress?.(e);
        }}
        style={[
          styles.base,
          { height: h, paddingHorizontal: size === "sm" ? space[4] : space[6], alignSelf: block ? "stretch" : "flex-start" },
          style,
          dim,
          physics.surface,
        ]}
      >
        {/* The pill itself. Two layers share one shape: the outer casts the glow (a clipped
            view can't), the inner clips the gradient and the light. */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.layer,
            { backgroundColor: BG[variant], borderWidth: variant === "glass" ? StyleSheet.hairlineWidth : 0, borderColor: c.borderStrong },
            glow && { shadowColor: glow.color },
            body,
            shadow,
          ]}
        />
        <Animated.View pointerEvents="none" style={[styles.layer, styles.clip, body]}>
          {variant === "primary" && <LinearGradient colors={BRAND_GRADIENT} start={{ x: 0, y: 0.2 }} end={{ x: 1, y: 0.8 }} style={StyleSheet.absoluteFill} />}
          <Animated.View style={[styles.light, physics.light]}>
            <Light color={tint.color} strength={tint.strength} id={`l-${variant}`} />
          </Animated.View>
          {loud && (
            <Animated.View style={[styles.charge, chargeStyle]}>
              <Light color="#FFFFFF" strength={0.55} id={`c-${variant}`} />
            </Animated.View>
          )}
        </Animated.View>

        <Animated.View style={[styles.content, label]}>
          {emoji ? <Text variant={size === "sm" ? "sm" : "md"}>{emoji}</Text> : icon ? <Feather name={icon} size={iconSize} color={fg} /> : null}
          <Text variant={size === "lg" ? "lg" : size === "md" ? "md" : "sm"} weight={size === "sm" ? "semibold" : "bold"} style={{ color: fg }} numberOfLines={1}>
            {children}
          </Text>
          {iconRight && <Feather name={iconRight} size={iconSize} color={fg} />}
        </Animated.View>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center, spin]}>
          {loading && (
            <Animated.View exiting={FadeOut.duration(dur.fast).reduceMotion(ReduceMotion.System)}>
              <ArcSpinner size={Math.round(h * 0.42)} color={fg} />
            </Animated.View>
          )}
        </Animated.View>
      </AnimatedPressable>
    </GestureDetector>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const ACircle = Animated.createAnimatedComponent(Circle);

/** A soft round light, drawn once at LIGHT_SIZE; only its transform and opacity animate. */
function Light({ color, strength, id }: { color: string; strength: number; id: string }) {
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

/**
 * The busy indicator: an arc whose length breathes (it grows while it turns, then its tail
 * catches up) on top of a steady turn, so it never looks like a stuck wheel. It turns even with
 * Reduce Motion, because it's information, not decoration.
 */
function ArcSpinner({ size, color }: { size: number; color: string }) {
  const stroke = Math.max(2, Math.round(size * 0.13));
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const turn = useSharedValue(0);
  const breathe = useSharedValue(0);
  useEffect(() => {
    turn.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false);
    breathe.value = withDelay(60, withRepeat(withTiming(1, { duration: 700, easing: ease.standard }), -1, true));
    return () => {
      cancelAnimation(turn);
      cancelAnimation(breathe);
    };
  }, [turn, breathe]);
  const rot = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360 + breathe.value * 120}deg` }] }));
  const arc = useAnimatedProps(() => ({ strokeDashoffset: circ * (0.82 - 0.58 * breathe.value) }));
  return (
    <Animated.View style={[{ width: size, height: size }, rot]}>
      <Svg width={size} height={size}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeOpacity={0.18} strokeWidth={stroke} fill="none" />
        <ACircle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} strokeLinecap="round" fill="none" strokeDasharray={`${circ} ${circ}`} animatedProps={arc} />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  layer: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, borderRadius: radius.full },
  clip: { overflow: "hidden" },
  light: { position: "absolute", left: 0, top: 0, width: LIGHT_SIZE, height: LIGHT_SIZE },
  charge: { position: "absolute", top: "50%", left: "50%", marginTop: -LIGHT_SIZE / 2, marginLeft: -LIGHT_SIZE / 2, width: LIGHT_SIZE, height: LIGHT_SIZE },
  content: { flexDirection: "row", alignItems: "center", gap: space[2] },
  center: { alignItems: "center", justifyContent: "center" },
});
