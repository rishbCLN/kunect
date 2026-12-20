// The wordmark on the left; alerts and your profile on the right, as round glass buttons.
// It frosts over the content as you scroll under it, tucks away while you scroll down and comes
// back as soon as you scroll up.
import { BlurView } from "expo-blur";
import { StyleSheet, View } from "react-native";
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Hero } from "../../components/motion/Hero";
import { Avatar } from "../../components/ui/Avatar";
import { IconButton } from "../../components/ui/IconButton";
import { Wordmark } from "../../components/ui/Logo";
import { MASTHEAD, space } from "../../lib/theme";
import type { StateResponse } from "../../lib/types";

export const TOP_BAR_HEIGHT = MASTHEAD.height;

export function TopBar({
  state,
  onAlerts,
  onProfile,
  scrollY,
  hide,
}: {
  state: StateResponse | null;
  onAlerts: () => void;
  onProfile: () => void;
  scrollY: SharedValue<number>;
  /** 0 shown, 1 tucked away (driven by the scroll; see Home). */
  hide: SharedValue<number>;
}) {
  const insets = useSafeAreaInsets();
  // At the top the bar is see-through; as content slides under it, the frosted glass and a
  // hairline fade in and the wordmark tucks in a little.
  const glass = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [0, 36], [0, 1], Extrapolation.CLAMP) }));
  const mark = useAnimatedStyle(() => {
    const s = interpolate(scrollY.value, [0, 80], [1, 0.84], Extrapolation.CLAMP);
    // Scale from the left edge, not the centre, so it stays put against the margin.
    return { transform: [{ translateX: -((1 - s) * 115) / 2 }, { scale: s }] };
  });
  // Tucking away: the bar slides up by its own height, so its frosted glass still covers the
  // status bar, while its contents shrink toward the top and fade, out of the clock's way.
  const wrap = useAnimatedStyle(() => ({ transform: [{ translateY: -TOP_BAR_HEIGHT * hide.value }] }));
  const contents = useAnimatedStyle(() => ({
    opacity: interpolate(hide.value, [0, 0.6], [1, 0], Extrapolation.CLAMP),
    transform: [{ translateY: 10 * hide.value }, { scale: 1 - 0.12 * hide.value }],
  }));
  return (
    <Animated.View style={[styles.wrap, { paddingTop: insets.top }, wrap]}>
      <Animated.View style={[StyleSheet.absoluteFill, glass]}>
        <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, styles.tint]} />
        <View style={styles.hairline} />
      </Animated.View>
      <Animated.View style={[styles.bar, contents]}>
        <Animated.View style={mark}>
          <Wordmark size={MASTHEAD.mark} masthead />
        </Animated.View>
        <View style={styles.actions}>
          <IconButton icon="bell" label="Alerts" badge={state?.unreadCount ?? 0} onPress={onAlerts} />
          {state && (
            <IconButton label="Your profile" onPress={onProfile} tone="plain">
              <Hero tag="me">
                <Avatar person={state.me} size={42} ring="outline" />
              </Hero>
            </IconButton>
          )}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 },
  bar: { height: TOP_BAR_HEIGHT, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space[5] },
  actions: { flexDirection: "row", alignItems: "center", gap: space[3] },
  tint: { backgroundColor: "rgba(10,9,14,0.72)" },
  hairline: { position: "absolute", left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.12)" },
});
