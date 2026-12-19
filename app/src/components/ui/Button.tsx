// Pill buttons. "primary" is the brand gradient, "lime" is the loud acid one for the single
// most important yes on a screen, "glass" sits quietly on any background.
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect } from "react";
import { ActivityIndicator, StyleSheet, type GestureResponderEvent, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { haptic } from "../../lib/motion";
import { BRAND, BRAND_GRADIENT, c, radius, space } from "../../lib/theme";
import { PressableScale } from "./PressableScale";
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

export function Button({ children, onPress, variant = "glass", size = "md", icon, emoji, iconRight, loading, disabled, block, style, accessibilityHint }: ButtonProps) {
  const off = disabled || loading;
  const fg = FG[variant];
  const loud = variant === "primary" || variant === "lime";
  // A band of light sweeps across loud buttons when pressed, like light catching a sticker.
  const sheen = useSharedValue(0);
  const sheenStyle = useAnimatedStyle(() => ({ opacity: sheen.value > 0 && sheen.value < 1 ? 1 : 0, transform: [{ translateX: -160 + sheen.value * 420 }, { rotate: "18deg" }] }));
  // Busy: the label fades and shrinks away while the spinner fades in, instead of a hard swap.
  const busy = useSharedValue(loading ? 1 : 0);
  useEffect(() => {
    busy.value = withTiming(loading ? 1 : 0, { duration: 160 });
  }, [loading, busy]);
  const labelStyle = useAnimatedStyle(() => ({ opacity: 1 - busy.value, transform: [{ scale: 1 - busy.value * 0.15 }] }));
  const spinStyle = useAnimatedStyle(() => ({ opacity: busy.value, transform: [{ scale: 0.6 + busy.value * 0.4 }] }));
  const iconSize = size === "sm" ? 15 : 18;
  const glow =
    variant === "primary"
      ? { shadowColor: BRAND.rose, shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 8 }
      : variant === "lime"
        ? { shadowColor: c.lime, shadowOpacity: 0.3, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 }
        : null;

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={children}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPressIn={() => {
        if (!loud) return;
        sheen.value = 0;
        sheen.value = withTiming(1, { duration: 520, easing: Easing.out(Easing.quad) });
      }}
      onPress={(e) => {
        if (loud) haptic.firm();
        else haptic.tap();
        onPress?.(e);
      }}
      style={[
        styles.base,
        {
          height: HEIGHT[size],
          paddingHorizontal: size === "sm" ? space[4] : space[6],
          backgroundColor: BG[variant],
          borderWidth: variant === "glass" ? StyleSheet.hairlineWidth : 0,
          borderColor: c.borderStrong,
          opacity: disabled && !loading ? 0.4 : 1,
          alignSelf: block ? "stretch" : "flex-start",
        },
        !off && glow,
        style,
      ]}
    >
      {variant === "primary" && <LinearGradient colors={BRAND_GRADIENT} start={{ x: 0, y: 0.2 }} end={{ x: 1, y: 0.8 }} style={[StyleSheet.absoluteFill, styles.round]} />}
      {loud && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.round, styles.clip]}>
          <Animated.View style={[styles.sheen, sheenStyle]}>
            <LinearGradient colors={["rgba(255,255,255,0)", "rgba(255,255,255,0.45)", "rgba(255,255,255,0)"]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
        </Animated.View>
      )}
      <Animated.View style={[styles.content, labelStyle]}>
        {emoji ? <Text variant={size === "sm" ? "sm" : "md"}>{emoji}</Text> : icon ? <Feather name={icon} size={iconSize} color={fg} /> : null}
        <Text variant={size === "lg" ? "lg" : size === "md" ? "md" : "sm"} weight={size === "sm" ? "semibold" : "bold"} style={{ color: fg }} numberOfLines={1}>
          {children}
        </Text>
        {iconRight && <Feather name={iconRight} size={iconSize} color={fg} />}
      </Animated.View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.center, spinStyle]}>
        {loading && <ActivityIndicator color={fg} />}
      </Animated.View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  round: { borderRadius: radius.full },
  content: { flexDirection: "row", alignItems: "center", gap: space[2] },
  clip: { overflow: "hidden" },
  sheen: { position: "absolute", top: -20, bottom: -20, width: 70 },
  center: { alignItems: "center", justifyContent: "center" },
});
