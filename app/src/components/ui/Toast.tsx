// Small messages that drop in from the top and leave by themselves. A thin line along the
// bottom of each one shrinks to show how long it will stay; flick it up (or sideways) to
// send it away sooner.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, { Easing, FadeOutUp, LinearTransition, ReduceMotion, runOnJS, SlideInUp, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { springs } from "../../lib/motion";
import { radius, space, useTheme } from "../../lib/theme";
import { Text } from "./Text";

type Tone = "info" | "success" | "error";
const EMOJI: Record<Tone, string> = { info: "🔔", success: "✨", error: "⚠️" };

interface Item {
  id: number;
  message: string;
  tone: Tone;
}

const ToastContext = createContext<(message: string, tone?: Tone) => void>(() => {});

export const useToast = () => useContext(ToastContext);

const VISIBLE_MS = 4000;
const MAX = 3;

function ToastItem({ item, onGone }: { item: Item; onGone: (id: number) => void }) {
  const { c } = useTheme();
  const tint = { info: c.accent, success: c.lime, error: c.danger }[item.tone];
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const life = useSharedValue(1);

  useEffect(() => {
    life.value = withTiming(0, { duration: VISIBLE_MS, easing: Easing.linear }, (done) => {
      if (done) runOnJS(onGone)(item.id);
    });
  }, [item.id, life, onGone]);

  const swipe = Gesture.Pan()
    .onUpdate((e) => {
      x.value = e.translationX;
      // Pulling down resists; pushing up follows the finger.
      y.value = e.translationY < 0 ? e.translationY : e.translationY * 0.25;
    })
    .onEnd((e) => {
      const away = e.translationY < -24 || e.velocityY < -500 || Math.abs(e.translationX) > 110 || Math.abs(e.velocityX) > 800;
      if (away) {
        const sideways = Math.abs(e.translationX) > Math.abs(e.translationY);
        if (sideways) x.value = withSpring(Math.sign(e.translationX || 1) * 500, { ...springs.gentle, velocity: e.velocityX });
        else y.value = withSpring(-200, { ...springs.gentle, velocity: e.velocityY });
        runOnJS(onGone)(item.id);
      } else {
        x.value = withSpring(0, springs.snappy);
        y.value = withSpring(0, springs.snappy);
      }
    });

  const drag = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { rotate: `${x.value / 40}deg` }],
    opacity: 1 - Math.min(0.6, Math.abs(x.value) / 300),
  }));
  const bar = useAnimatedStyle(() => ({ transform: [{ scaleX: life.value }] }));

  return (
    <Animated.View
      entering={SlideInUp.springify().damping(16).stiffness(200).reduceMotion(ReduceMotion.System)}
      exiting={FadeOutUp.duration(180).reduceMotion(ReduceMotion.System)}
      layout={LinearTransition.springify().damping(20).reduceMotion(ReduceMotion.System)}
    >
      <GestureDetector gesture={swipe}>
        <Animated.View accessibilityRole="alert" accessibilityHint="Swipe up to dismiss" style={[styles.toast, { backgroundColor: c.surface2, borderColor: tint, shadowColor: c.shadow }, drag]}>
          <View style={[styles.icon, { backgroundColor: c.glassStrong }]}>
            <Text variant="sm">{EMOJI[item.tone]}</Text>
          </View>
          <Text variant="sm" weight="semibold" style={styles.text}>
            {item.message}
          </Text>
          <View style={styles.barTrack} pointerEvents="none">
            <Animated.View style={[styles.bar, { backgroundColor: tint }, bar]} />
          </View>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const next = useRef(1);
  const insets = useSafeAreaInsets();

  const gone = useCallback((id: number) => setItems((list) => list.filter((i) => i.id !== id)), []);
  const show = useCallback((message: string, tone: Tone = "info") => {
    const id = next.current++;
    setItems((list) => [{ id, message, tone }, ...list].slice(0, MAX));
  }, []);
  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <View pointerEvents="box-none" style={[styles.host, { top: insets.top + space[2] }]}>
        {items.map((t) => (
          <ToastItem key={t.id} item={t} onGone={gone} />
        ))}
      </View>
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  host: { position: "absolute", left: space[4], right: space[4], gap: space[2], zIndex: 1000 },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[2],
    paddingLeft: space[2],
    paddingRight: space[5],
    borderRadius: radius.full,
    borderWidth: 1,
    shadowOpacity: 0.5,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
    overflow: "hidden",
  },
  text: { flex: 1 },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  barTrack: { position: "absolute", left: space[6], right: space[6], bottom: 3, height: 2, borderRadius: 1, overflow: "hidden" },
  bar: { flex: 1, borderRadius: 1, opacity: 0.7, transformOrigin: "left" },
});
