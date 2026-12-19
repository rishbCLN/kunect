// Small messages that drop in from the top and leave by themselves.
//
// Motion (DESIGN.md, section 5, "Toasts"):
// - Arrival: each toast is born as a small dot that drops from the top edge and then opens
//   sideways into its pill; only then does its text fade up. It reads as one object growing,
//   not a box sliding in. Its haptic matches its tone (success, error, a plain tick).
// - Stack: older toasts tuck behind the newest as a deck (each a little smaller and lower)
//   instead of pushing a list down the screen. Tap the deck to fan it out; tap again to fold
//   it. While it is fanned out, nothing times out.
// - Time: a thin line shows how long it will stay. Touching a toast holds it: the line stops,
//   and carries on from where it was when you let go.
// - Dismiss: throw it up or sideways. It follows the finger (resisting downward pulls), the
//   decision counts the throw's speed as well as its distance, it leaves at the speed you
//   threw it, and sideways throws tip it like a card. Crossing the line gives a detent haptic.
// - Leaving on its own: arrival in reverse. The text fades, the pill closes into a dot and the
//   dot lifts away.
// - Reduce Motion: no morph, deck offsets or tipping; toasts fade in and out.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { dur, ease, haptic, springs } from "../../lib/motion";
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

/**
 * Where toasts are drawn. A sheet is a Modal, which is its own window above the app, so toasts
 * drawn at the root would sit hidden behind it (an error from a sheet's button would show
 * nowhere). While a sheet is open it places a <ToastOutlet /> inside itself and the toasts
 * move there; the newest outlet wins, and with none they are drawn at the root.
 */
const OutletContext = createContext<{ claim: (id: number) => () => void; top: number | null; host: ReactNode } | null>(null);
let nextOutlet = 1;

export function ToastOutlet() {
  const ctx = useContext(OutletContext);
  const [id] = useState(() => nextOutlet++);
  const claim = ctx?.claim;
  useEffect(() => claim?.(id), [claim, id]);
  return ctx && ctx.top === id ? <>{ctx.host}</> : null;
}

const VISIBLE_MS = 4000;
/** Toasts shown at once; one more is kept (hidden at the back) so it can fade out, not vanish. */
const MAX = 3;
/** Deck: how much lower and smaller each older toast sits behind the newest. */
const PEEK = 9;
const SHRINK = 0.055;
const GAP = space[2];
const EST_H = 52;
/** Throw thresholds (points), after projecting the throw a tenth of a second ahead. */
const AWAY_Y = 28;
const AWAY_X = 110;

function ToastItem({
  item,
  index,
  expanded,
  offset,
  onGone,
  onHeight,
  onTap,
}: {
  item: Item;
  index: number;
  expanded: boolean;
  /** Distance from the top when the deck is fanned out. */
  offset: number;
  onGone: (id: number) => void;
  onHeight: (id: number, h: number) => void;
  onTap: () => void;
}) {
  const { c } = useTheme();
  const reduced = useReducedMotion();
  const tint = { info: c.accent, success: c.lime, error: c.danger }[item.tone];

  const w = useSharedValue(0);
  const h = useSharedValue(EST_H);
  const x = useSharedValue(0);
  const y = useSharedValue(reduced ? 0 : -64);
  const grow = useSharedValue(reduced ? 1 : 0); // 0 = a dot, 1 = the full pill
  const shown = useSharedValue(0); // the text (and, with Reduce Motion, the whole toast)
  const life = useSharedValue(1);
  const leaving = useSharedValue(0);
  const held = useSharedValue(0);
  const open = useSharedValue(expanded ? 1 : 0); // the deck is fanned out (for timers)
  const fan = useSharedValue(expanded ? 1 : 0); // the same, sprung, for drawing
  const armed = useSharedValue(0);
  const slot = useSharedValue(index);
  const top = useSharedValue(offset);

  const leave = (how: "timer" | "up" | "side", vx = 0, vy = 0) => {
    "worklet";
    if (leaving.value) return;
    leaving.value = 1;
    cancelAnimation(life);
    const done = (finished?: boolean) => {
      "worklet";
      if (finished) runOnJS(onGone)(item.id);
    };
    if (reduced) {
      shown.value = withTiming(0, { duration: dur.fast }, done);
    } else if (how === "timer") {
      shown.value = withTiming(0, { duration: dur.fast, easing: ease.accelerate });
      grow.value = withDelay(60, withSpring(0, { ...springs.snappy, overshootClamping: true }));
      y.value = withDelay(dur.base, withTiming(-64, { duration: dur.base, easing: ease.accelerate }, done));
    } else if (how === "up") {
      y.value = withSpring(-220, { ...springs.gentle, velocity: vy, overshootClamping: true }, done);
    } else {
      x.value = withSpring(Math.sign(x.value || vx || 1) * 520, { ...springs.gentle, velocity: vx, overshootClamping: true }, done);
    }
  };

  const run = () => {
    "worklet";
    // Count down whatever is left, so a held or fanned-out toast picks up where it stopped.
    life.value = withTiming(0, { duration: life.value * VISIBLE_MS, easing: Easing.linear }, (finished) => {
      if (finished) leave("timer");
    });
  };

  // Arrival: drop, open sideways, then the text.
  useEffect(() => {
    if (reduced) {
      shown.value = withTiming(1, { duration: dur.base });
    } else {
      y.value = withSpring(0, { ...springs.snappy, damping: 17 });
      grow.value = withDelay(70, withSpring(1, { ...springs.snappy, overshootClamping: true }));
      shown.value = withDelay(150, withTiming(1, { duration: dur.base, easing: ease.decelerate }));
    }
    if (!expanded) run();
    // Runs once, on arrival.
  }, []);

  // Fanning the deck out holds every timer; folding it starts them again.
  useEffect(() => {
    open.value = expanded ? 1 : 0;
    fan.value = reduced ? (expanded ? 1 : 0) : withSpring(expanded ? 1 : 0, springs.snappy);
    if (leaving.value) return;
    if (expanded) cancelAnimation(life);
    else if (!held.value) run();
  }, [expanded]);

  useEffect(() => {
    slot.value = reduced ? withTiming(index, { duration: dur.base }) : withSpring(index, springs.snappy);
    top.value = reduced ? withTiming(offset, { duration: dur.base }) : withSpring(offset, springs.snappy);
    // A toast pushed past the deck's last place times out quickly, so it fades rather than vanishes.
    if (index >= MAX && !leaving.value) leave("timer");
  }, [index, offset]);

  const swipe = Gesture.Pan()
    .onBegin(() => {
      held.value = 1;
      cancelAnimation(life);
    })
    .onUpdate((e) => {
      x.value = e.translationX;
      // Pushing up follows the finger; pulling down resists.
      y.value = e.translationY < 0 ? e.translationY : e.translationY * 0.25;
      const past = -y.value > AWAY_Y || Math.abs(x.value) > AWAY_X ? 1 : 0;
      if (past !== armed.value) {
        armed.value = past;
        runOnJS(haptic.select)();
      }
    })
    .onEnd((e) => {
      const py = e.translationY + e.velocityY * 0.1;
      const px = e.translationX + e.velocityX * 0.1;
      if (Math.abs(px) > AWAY_X && Math.abs(px) > Math.abs(py)) leave("side", e.velocityX, e.velocityY);
      else if (-py > AWAY_Y) leave("up", e.velocityX, e.velocityY);
      else {
        x.value = withSpring(0, { ...springs.snappy, velocity: e.velocityX });
        y.value = withSpring(0, { ...springs.snappy, velocity: e.velocityY });
      }
    })
    .onFinalize(() => {
      held.value = 0;
      armed.value = 0;
      if (!leaving.value && !open.value) run();
    });
  const tap = Gesture.Tap().onEnd(() => runOnJS(onTap)());
  const gesture = Gesture.Exclusive(swipe, tap);

  const card = useAnimatedStyle(() => {
    const folded = reduced ? 0 : 1 - fan.value;
    const deckY = slot.value * PEEK;
    return {
      opacity:
        interpolate(slot.value, [0, 1, 2, 3], [1, 0.82, 0.6, 0], Extrapolation.CLAMP) *
        (reduced ? shown.value : 1) *
        (1 - Math.min(0.6, Math.abs(x.value) / 300)),
      transform: [
        // Folded: peeking under the newest. Fanned out: stacked by measured heights.
        { translateY: reduced ? (fan.value ? top.value : 0) : deckY + (top.value - deckY) * fan.value },
        { translateX: x.value },
        { translateY: y.value },
        { rotate: reduced ? "0deg" : `${x.value / 36}deg` },
        { scale: 1 - SHRINK * slot.value * folded },
      ],
    };
  });
  // The pill itself: closes to a circle the height of the toast when `grow` is 0.
  const pill = useAnimatedStyle(() => {
    const inset = (1 - grow.value) * Math.max(0, (w.value - h.value) / 2);
    return { left: inset, right: inset, opacity: interpolate(grow.value, [0, 0.12], [0, 1], Extrapolation.CLAMP) };
  });
  const content = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: (1 - shown.value) * 6 }] }));
  const bar = useAnimatedStyle(() => ({ transform: [{ scaleX: life.value }] }));

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        accessibilityRole="alert"
        accessibilityHint="Swipe up to dismiss"
        pointerEvents={index >= MAX ? "none" : "auto"}
        onLayout={(e: LayoutChangeEvent) => {
          w.value = e.nativeEvent.layout.width;
          h.value = e.nativeEvent.layout.height;
          onHeight(item.id, e.nativeEvent.layout.height);
        }}
        style={[styles.slot, { zIndex: MAX + 1 - index }, card]}
      >
        <Animated.View pointerEvents="none" style={[styles.pill, { backgroundColor: c.surface2, borderColor: tint, shadowColor: c.shadow }, pill]} />
        <Animated.View style={[styles.toast, content]}>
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
      </Animated.View>
    </GestureDetector>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [heights, setHeights] = useState<Record<number, number>>({});
  const next = useRef(1);
  const insets = useSafeAreaInsets();
  const [outlets, setOutlets] = useState<number[]>([]);
  const claim = useCallback((id: number) => {
    setOutlets((list) => [...list, id]);
    return () => setOutlets((list) => list.filter((x) => x !== id));
  }, []);
  const top = outlets.length ? outlets[outlets.length - 1] : null;

  const gone = useCallback((id: number) => {
    setItems((list) => list.filter((i) => i.id !== id));
    setHeights(({ [id]: _drop, ...rest }) => rest);
  }, []);
  const show = useCallback((message: string, tone: Tone = "info") => {
    const id = next.current++;
    setItems((list) => [{ id, message, tone }, ...list].slice(0, MAX + 1));
    if (tone === "success") haptic.success();
    else if (tone === "error") haptic.error();
    else haptic.select();
  }, []);
  const onHeight = useCallback((id: number, h: number) => setHeights((m) => (m[id] === h ? m : { ...m, [id]: h })), []);
  const toggle = useCallback(() => setExpanded((e) => !e), []);
  const value = useMemo(() => show, [show]);

  // Fold the deck again once there is nothing left to fan out.
  useEffect(() => {
    if (items.length < 2 && expanded) setExpanded(false);
  }, [items.length, expanded]);

  const visible = items.slice(0, MAX);
  const offsets: number[] = [];
  let acc = 0;
  for (const t of items) {
    offsets.push(acc);
    acc += (heights[t.id] ?? EST_H) + GAP;
  }
  // The host is as tall as what it shows, so touches reach every toast (Android drops touches
  // outside a parent's bounds).
  const first = visible[0] ? (heights[visible[0].id] ?? EST_H) : 0;
  const fanned = visible.reduce((sum, t) => sum + (heights[t.id] ?? EST_H) + GAP, 0);
  const hostH = visible.length === 0 ? 0 : expanded ? fanned : first + PEEK * (visible.length - 1) + 6;

  const host = (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + space[2], height: hostH }]}>
      {items.map((t, i) => (
        <ToastItem key={t.id} item={t} index={i} expanded={expanded} offset={offsets[i] ?? 0} onGone={gone} onHeight={onHeight} onTap={toggle} />
      ))}
    </View>
  );

  return (
    <ToastContext.Provider value={value}>
      <OutletContext.Provider value={{ claim, top, host }}>
        {children}
        {top === null && host}
      </OutletContext.Provider>
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  host: { position: "absolute", left: space[4], right: space[4], zIndex: 1000 },
  slot: { position: "absolute", left: 0, right: 0, top: 0 },
  pill: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    borderRadius: radius.full,
    borderWidth: 1,
    shadowOpacity: 0.5,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[2],
    paddingLeft: space[2],
    paddingRight: space[5],
    borderRadius: radius.full,
    overflow: "hidden",
  },
  text: { flex: 1 },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  barTrack: { position: "absolute", left: space[6], right: space[6], bottom: 3, height: 2, borderRadius: 1, overflow: "hidden" },
  bar: { flex: 1, borderRadius: 1, opacity: 0.7, transformOrigin: "left" },
});
