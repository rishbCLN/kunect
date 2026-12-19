// The wordmark on the left; alerts and your profile on the right, as round glass buttons.
// It frosts over the content as you scroll under it.
import { BlurView } from "expo-blur";
import { StyleSheet, View } from "react-native";
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Hero } from "../../components/motion/Hero";
import { Avatar } from "../../components/ui/Avatar";
import { IconButton } from "../../components/ui/IconButton";
import { Wordmark } from "../../components/ui/Logo";
import { space } from "../../lib/theme";
import type { StateResponse } from "../../lib/types";

export const TOP_BAR_HEIGHT = 60;

export function TopBar({ state, onAlerts, onProfile, scrollY }: { state: StateResponse | null; onAlerts: () => void; onProfile: () => void; scrollY: SharedValue<number> }) {
  const insets = useSafeAreaInsets();
  // At the top the bar is see-through; as content slides under it, the frosted glass and a
  // hairline fade in and the wordmark tucks in a little.
  const glass = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [0, 36], [0, 1], Extrapolation.CLAMP) }));
  const mark = useAnimatedStyle(() => {
    const s = interpolate(scrollY.value, [0, 80], [1, 0.84], Extrapolation.CLAMP);
    // Scale from the left edge, not the centre, so it stays put against the margin.
    return { transform: [{ translateX: -((1 - s) * 115) / 2 }, { scale: s }] };
  });
  return (
    <View style={[styles.wrap, { paddingTop: insets.top }]}>
      <Animated.View style={[StyleSheet.absoluteFill, glass]}>
        <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, styles.tint]} />
        <View style={styles.hairline} />
      </Animated.View>
      <View style={styles.bar}>
        <Animated.View style={mark}>
          <Wordmark size={30} />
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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", top: 0, left: 0, right: 0, zIndex: 10 },
  bar: { height: TOP_BAR_HEIGHT, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space[5] },
  actions: { flexDirection: "row", alignItems: "center", gap: space[3] },
  tint: { backgroundColor: "rgba(10,9,14,0.72)" },
  hairline: { position: "absolute", left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.12)" },
});
