// Press physics for anything you tap: the surface reacts to *where* and *how* the finger touches
// it, not just *that* it was touched.
//
// - It reads the finger on the UI thread (a gesture observer that never takes the touch away
//   from Pressable), so the press starts on the same frame as the finger lands. A plain
//   Pressable reports the touch through the JS thread first, which can lag by a frame or more.
// - The surface tips toward the finger like a physical key, sinks, and softens its shadow.
// - A light blooms under the finger and follows it; a committed tap spreads that light across
//   the whole surface, so the confirmation starts where you touched.
// - Dragging while pressed pulls the surface after the finger with rubber-band resistance and
//   stretches it a little along the drag. Drag past the edge and it lets go with a detent
//   haptic, which is the moment the tap is cancelled; slide back in and it grabs again.
// - Letting go springs back carrying the finger's speed, so a quick flick-off settles
//   differently from a slow release.
// - Reduce Motion keeps the sink and the light (they are feedback) and drops the tilt, pull
//   and stretch.
//
// Pressable still owns the tap itself (onPress, accessibility, keyboard and scroll
// cancellation); this hook only owns how it looks and feels.
import { useEffect, useMemo } from "react";
import type { LayoutChangeEvent } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import { makeMutable, runOnJS, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { dur, ease, haptic, press, rubber, springs } from "../../lib/motion";

/**
 * Where on the screen the last tap that counted landed (screen coordinates). Transitions that
 * start from "where you touched", like the sign-in wipe, read it.
 */
export const lastTap = makeMutable({ x: -1, y: -1, t: 0 });

/** The light is drawn once at this size and scaled, so only transforms animate. */
export const LIGHT_SIZE = 180;

export interface PressPhysicsOptions {
  /** When false the surface ignores touches (a disabled or busy button). */
  enabled: boolean;
  /** How far it sinks; defaults to the motion token. */
  scaleTo?: number;
  /** Set false for surfaces that shouldn't tip (very small or very wide things). */
  tilt?: boolean;
  /** Extra scale on top of the press (0 = none), for moments the owner drives itself. */
  boost?: SharedValue<number>;
  /** A flat turn (degrees) at full press, for sticker-like cards that twist as they're pressed. */
  twist?: number;
}

export function usePressPhysics({ enabled, scaleTo = press.scale, tilt = true, boost, twist = 0 }: PressPhysicsOptions) {
  const reduced = useReducedMotion();

  const on = useSharedValue(enabled ? 1 : 0);
  useEffect(() => {
    on.value = enabled ? 1 : 0;
  }, [enabled, on]);

  const w = useSharedValue(0);
  const h = useSharedValue(0);
  const held = useSharedValue(0); // a finger is down and inside the retention area
  const p = useSharedValue(0); // press depth 0..1
  const nx = useSharedValue(0); // finger position, -1..1 from the centre
  const ny = useSharedValue(0);
  const pullX = useSharedValue(0);
  const pullY = useSharedValue(0);
  const lx = useSharedValue(0); // light centre, in points from the top left
  const ly = useSharedValue(0);
  const lightA = useSharedValue(0);
  const lightS = useSharedValue(0);
  const start = useSharedValue({ x: 0, y: 0 });
  const last = useSharedValue({ x: 0, y: 0, t: 0, vx: 0, vy: 0 });

  const gesture = useMemo(() => {
    const allowMotion = !reduced;

    const grab = (x: number, y: number) => {
      "worklet";
      held.value = 1;
      p.value = withSpring(1, springs.press);
      if (allowMotion && tilt && w.value > 0) {
        nx.value = withSpring(Math.max(-1, Math.min(1, (x / w.value) * 2 - 1)), springs.snappy);
        ny.value = withSpring(Math.max(-1, Math.min(1, (y / h.value) * 2 - 1)), springs.snappy);
      }
      lx.value = x;
      ly.value = y;
      lightA.value = withTiming(1, { duration: press.lightIn, easing: ease.decelerate });
      if (allowMotion) {
        lightS.value = 0.35;
        lightS.value = withSpring(1, springs.snappy);
      } else {
        lightS.value = 1;
      }
    };

    const letGo = (committed: boolean) => {
      "worklet";
      held.value = 0;
      const v = last.value;
      p.value = withSpring(0, springs.release);
      nx.value = withSpring(0, springs.release);
      ny.value = withSpring(0, springs.release);
      // The pull returns with the finger's own speed (scaled to how little the pull moves).
      pullX.value = withSpring(0, { ...springs.release, velocity: v.vx * 0.06 });
      pullY.value = withSpring(0, { ...springs.release, velocity: v.vy * 0.06 });
      if (committed) {
        // The light spreads from the touch point over the whole surface, then fades.
        // lightS is relative to the held size (2.2 x height), so this reaches past the far end.
        const cover = (Math.max(w.value, h.value) * 2.6) / (Math.max(h.value, 1) * 2.2);
        lightS.value = allowMotion ? withTiming(cover, { duration: press.flash, easing: ease.decelerate }) : lightS.value;
        lightA.value = withTiming(0, { duration: press.flash, easing: ease.decelerate });
      } else {
        lightA.value = withTiming(0, { duration: dur.fast, easing: ease.accelerate });
      }
    };

    const outside = (x: number, y: number) => {
      "worklet";
      const r = press.retain;
      return x < -r.left || y < -r.top || x > w.value + r.right || y > h.value + r.bottom;
    };

    return Gesture.Manual()
      .cancelsTouchesInView(false)
      .onTouchesDown((e) => {
        const t = e.changedTouches[0];
        if (!t || on.value === 0 || e.numberOfTouches > 1) return;
        start.value = { x: t.x, y: t.y };
        last.value = { x: t.x, y: t.y, t: Date.now(), vx: 0, vy: 0 };
        grab(t.x, t.y);
      })
      .onTouchesMove((e) => {
        const t = e.changedTouches[0];
        if (!t || on.value === 0) return;
        const now = Date.now();
        const prev = last.value;
        const dt = Math.max(1, now - prev.t);
        last.value = { x: t.x, y: t.y, t: now, vx: ((t.x - prev.x) / dt) * 1000, vy: ((t.y - prev.y) / dt) * 1000 };

        const out = outside(t.x, t.y);
        if (out && held.value === 1) {
          letGo(false);
          runOnJS(haptic.select)();
          return;
        }
        if (!out && held.value === 0) {
          grab(t.x, t.y);
          runOnJS(haptic.select)();
        }
        if (held.value === 0) return;

        if (allowMotion) {
          pullX.value = rubber(t.x - start.value.x, press.pull, Math.max(w.value, 1));
          pullY.value = rubber(t.y - start.value.y, press.pull * 0.6, Math.max(h.value, 1));
          if (tilt && w.value > 0) {
            nx.value = withSpring(Math.max(-1, Math.min(1, (t.x / w.value) * 2 - 1)), springs.snappy);
            ny.value = withSpring(Math.max(-1, Math.min(1, (t.y / h.value) * 2 - 1)), springs.snappy);
          }
          // The light trails the finger a touch, like something liquid under glass.
          lx.value = withSpring(Math.max(0, Math.min(w.value, t.x)), springs.snappy);
          ly.value = withSpring(Math.max(0, Math.min(h.value, t.y)), springs.snappy);
        }
      })
      .onTouchesUp((e) => {
        const t = e.changedTouches[0];
        if (held.value === 0) return;
        const committed = !!t && on.value === 1 && !outside(t.x, t.y);
        if (committed && t) lastTap.value = { x: t.absoluteX, y: t.absoluteY, t: Date.now() };
        letGo(committed);
      })
      .onTouchesCancelled(() => {
        // A scroll view took the touch: no tap happened.
        if (held.value === 1) letGo(false);
      })
      .onFinalize(() => {
        if (held.value === 1) letGo(false);
      });
  }, [reduced, tilt, on, w, h, held, p, nx, ny, pullX, pullY, lx, ly, lightA, lightS, start, last]);

  const surface = useAnimatedStyle(() => {
    const maxY = Math.min(press.tiltY, press.tiltBudget / Math.max(w.value, 1));
    const sx = Math.abs(pullX.value) / press.pull;
    const sy = Math.abs(pullY.value) / (press.pull * 0.6);
    const s = (1 - (1 - scaleTo) * p.value) * (1 + (boost ? boost.value : 0));
    return {
      transform: [
        { perspective: press.perspective },
        { translateX: pullX.value },
        { translateY: pullY.value },
        // Pressing the right side pushes the right edge away; pressing low pushes the bottom away.
        { rotateX: `${-ny.value * press.tiltX * p.value}deg` },
        { rotateY: `${nx.value * maxY * p.value}deg` },
        { rotate: `${twist * p.value}deg` },
        // Stretch along the drag, give a little across it, so the volume reads as constant.
        { scaleX: s * (1 + press.stretch * sx - press.stretch * 0.5 * sy) },
        { scaleY: s * (1 + press.stretch * sy - press.stretch * 0.5 * sx) },
      ],
    };
  });

  const light = useAnimatedStyle(() => {
    const hold = (Math.max(h.value, 1) * 2.2) / LIGHT_SIZE;
    return {
      opacity: lightA.value,
      transform: [{ translateX: lx.value - LIGHT_SIZE / 2 }, { translateY: ly.value - LIGHT_SIZE / 2 }, { scale: Math.max(0.001, hold * lightS.value) }],
    };
  });

  const onLayout = (e: LayoutChangeEvent) => {
    w.value = e.nativeEvent.layout.width;
    h.value = e.nativeEvent.layout.height;
  };

  return { gesture, surface, light, onLayout, depth: p, width: w, height: h };
}
