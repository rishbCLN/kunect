// Round glass buttons for the top bar and overlays, with an optional unread badge.
import { Feather } from "@expo/vector-icons";
import { useEffect, useRef, type ReactNode } from "react";
import { StyleSheet } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, ZoomIn, ZoomOut } from "react-native-reanimated";
import { haptic, springs } from "../../lib/motion";
import { c, radius, TAP } from "../../lib/theme";
import { PressableScale } from "./PressableScale";
import { Text } from "./Text";

export function IconButton({
  icon,
  label,
  onPress,
  badge = 0,
  size = TAP,
  tone = "glass",
  children,
}: {
  icon?: keyof typeof Feather.glyphMap;
  label: string;
  onPress: () => void;
  badge?: number;
  size?: number;
  tone?: "glass" | "plain" | "dark";
  /** Custom content in place of an icon (an avatar, an emoji). */
  children?: ReactNode;
}) {
  const bg = tone === "glass" ? c.glassStrong : tone === "dark" ? "rgba(10,9,14,0.6)" : "transparent";
  // When something new arrives (the badge goes up), the bell is struck: it swings from its top
  // on an underdamped spring kicked with an angular velocity, so the swing decays like a real
  // bell instead of playing back a fixed wiggle. A second arrival mid-swing strikes it again from
  // wherever it is. It never moves for a badge going down.
  const reduced = useReducedMotion();
  const ring = useSharedValue(0);
  const last = useRef(badge);
  useEffect(() => {
    if (badge > last.current) {
      if (!reduced) ring.value = withSpring(0, { ...springs.bouncy, damping: 4, stiffness: 420, mass: 0.5, velocity: 420 });
      haptic.select();
    }
    last.current = badge;
  }, [badge, ring, reduced]);
  const iconStyle = useAnimatedStyle(() => ({ transformOrigin: "50% 8%", transform: [{ rotate: `${ring.value}deg` }] }));
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} unread` : label}
      onPress={onPress}
      scaleTo={0.88}
      hitSlop={6}
      light={tone === "plain" ? undefined : { strength: 0.22 }}
      style={[styles.button, { width: size, height: size, borderRadius: size / 2, backgroundColor: bg, borderColor: c.border, borderWidth: tone === "plain" ? 0 : StyleSheet.hairlineWidth }]}
    >
      {children ?? (icon && (
        <Animated.View style={iconStyle}>
          <Feather name={icon} size={Math.round(size * 0.44)} color={c.text} />
        </Animated.View>
      ))}
      {badge > 0 && (
        <Animated.View key={badge} entering={ZoomIn.springify().damping(8)} exiting={ZoomOut} style={[styles.badge, { backgroundColor: c.brand, borderColor: c.bg }]}>
          <Text variant="xs" weight="heavy" tone="onBrand" style={styles.badgeText}>
            {badge > 9 ? "9+" : String(badge)}
          </Text>
        </Animated.View>
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: { borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  badge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    borderWidth: 2.5,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontSize: 10, lineHeight: 12 },
});
