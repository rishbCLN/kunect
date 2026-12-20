/*
 * The intro: the app's own story in under five seconds, told with the app's own pieces.
 *
 *  1. Two people arrive. Their colour (vibe) glows in from opposite corners over film grain,
 *     and two avatars with their emoji drop in on a spring, each with a breathing ring.
 *  2. One asks. A dashed line draws from one to the other and a heart travels along it, the
 *     way a request waits on the home screen. The other ring flashes lime: yes.
 *  3. They connect. Both are pulled together; the emoji flick away, the fills drain, and the
 *     two rings lock into the Kunect mark with a pop and a bloom of light.
 *  4. The name sets, letter by letter, and its hot dot drops in last. "close, by choice".
 *  Then the wordmark flies up into the top bar of whatever screen is underneath (sign-in, or
 *  home on a replay), landing on that screen's own wordmark (MASTHEAD), while the rest dissolves.
 *
 * One clock (`t`, in ms) drives everything, so the whole film reads off one table (ACT) and
 * nothing can drift out of sync. Plays once per install (App.tsx decides). "Skip intro"
 * dissolves it at once. With Reduce Motion it's a still frame of the mark and name that fades.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, Line, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";
import { GradientText } from "../components/ui/GradientText";
import { mastheadHandoff } from "../components/ui/Logo";
import { Text } from "../components/ui/Text";
import { Grain } from "../components/ui/Texture";
import { haptic } from "../lib/motion";
import { BRAND, c, DUO, FONT, MASTHEAD, radius, space, VIBE } from "../lib/theme";

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedLine = Animated.createAnimatedComponent(Line);

/** The film, in ms. Each act is [start, end]. */
const ACT = {
  glow: [0, 800],
  arriveA: [100, 850],
  arriveB: [220, 970],
  line: [900, 1350],
  heart: [1000, 1600],
  yes: [1600, 2000],
  pull: [1900, 2620],
  lock: [2600, 2900],
  word: [2700, 3400],
  dot: [3280, 3700],
  tag: [3250, 3750],
  exit: [3950, 4650],
} as const;
const TOTAL = ACT.exit[1];
const REDUCED_HOLD = 1500;
const WORD = "kunect";

/* ----------------------------------------------------------------- curves (worklets) */

function seg(t: number, span: readonly [number, number]) {
  "worklet";
  return Math.min(1, Math.max(0, (t - span[0]) / (span[1] - span[0])));
}
function inOut(x: number) {
  "worklet";
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}
function out(x: number) {
  "worklet";
  return 1 - Math.pow(1 - x, 3);
}
/** Arrives past the mark and settles back, like a spring with a little bounce. */
function overshoot(x: number) {
  "worklet";
  const k = 1.9;
  return 1 + (k + 1) * Math.pow(x - 1, 3) + k * Math.pow(x - 1, 2);
}
/** Slow start, decisive arrival (the feel of ease.pull). */
function pull(x: number) {
  "worklet";
  return x < 0.5 ? 16 * Math.pow(x, 5) : 1 - Math.pow(-2 * x + 2, 5) / 2;
}
/** 0 → 1 → 0 over the segment. */
function bump(x: number) {
  "worklet";
  return Math.sin(Math.PI * x);
}
function mix(a: number, b: number, x: number) {
  "worklet";
  return a + (b - a) * x;
}

/* ----------------------------------------------------------------- layout */

interface Stage {
  W: number;
  H: number;
  /** Centre of the composition. */
  cx: number;
  cy: number;
  /** Avatar radius. */
  R: number;
  /** Where the two avatars rest before they're pulled together. */
  Ax: number;
  Ay: number;
  Bx: number;
  By: number;
  /** The finished mark: ring radius, each ring's offset from centre, stroke (Logo.tsx's proportions). */
  ring: number;
  off: number;
  stroke: number;
}

function makeStage(W: number, H: number): Stage {
  const cx = W / 2;
  const cy = H * 0.42;
  const R = Math.min(W * 0.14, 62);
  const ring = Math.min(W * 0.07, 32);
  return { W, H, cx, cy, R, Ax: cx - W * 0.25, Ay: cy + R * 1.05, Bx: cx + W * 0.25, By: cy - R * 1.05, ring, off: (ring * 8) / 15, stroke: (ring * 6) / 15 };
}

/** Where person `i` is at time `t`: dropping in, resting with a breath, then pulled into the mark. */
function personAt(t: number, i: number, s: Stage) {
  "worklet";
  const restX = i === 0 ? s.Ax : s.Bx;
  const restY = i === 0 ? s.Ay : s.By;
  const fromX = i === 0 ? -s.R * 1.5 : s.W + s.R * 1.5;
  const fromY = i === 0 ? s.H * 0.78 : s.H * 0.06;
  const arrive = overshoot(seg(t, i === 0 ? ACT.arriveA : ACT.arriveB));
  const p = pull(seg(t, ACT.pull));
  // A slow breath while they wait, which dies away as they're pulled in.
  const breathe = Math.sin(t / 380 + i * 2) * (1 - p);
  return {
    x: mix(mix(fromX, restX, arrive), s.cx + (i === 0 ? -s.off : s.off), p),
    y: mix(mix(fromY, restY, arrive), s.cy, p) + breathe * 3,
    r: mix(s.R, s.ring, p),
    breathe,
    arrive,
    p,
  };
}

/** The request line runs from edge to edge of the two avatars (not centre to centre). */
function lineEnds(t: number, s: Stage) {
  "worklet";
  const a = personAt(t, 0, s);
  const b = personAt(t, 1, s);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.max(1, Math.hypot(dx, dy));
  return {
    sx: a.x + (dx / len) * (a.r + 12),
    sy: a.y + (dy / len) * (a.r + 12),
    ex: b.x - (dx / len) * (b.r + 12),
    ey: b.y - (dy / len) * (b.r + 12),
  };
}

/* ----------------------------------------------------------------- pieces */

type GlowPath = (t: number) => { x: number; y: number; s: number; o: number };

/** One soft coloured light that moves, grows and fades on the clock. */
function Glow({ t, size, color, path }: { t: SharedValue<number>; size: number; color: string; path: GlowPath }) {
  const a = useAnimatedStyle(() => {
    const p = path(t.value);
    return { opacity: p.o, transform: [{ translateX: p.x - size / 2 }, { translateY: p.y - size / 2 }, { scale: p.s }] };
  });
  const id = `glow-${color.slice(1)}`;
  return (
    <Animated.View style={[styles.abs, { width: size, height: size }, a]} pointerEvents="none">
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={0.85} />
            <Stop offset="0.5" stopColor={color} stopOpacity={0.28} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={size} height={size} fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

/** A person's emoji: rides on their avatar, then flicks away (up, outward, spinning) as they're pulled in. */
function Face({ t, i, s }: { t: SharedValue<number>; i: number; s: Stage }) {
  const a = useAnimatedStyle(() => {
    const at = personAt(t.value, i, s);
    const flick = out(seg(t.value, [ACT.pull[0] + 60, ACT.pull[0] + 520]));
    const dir = i === 0 ? -1 : 1;
    return {
      opacity: Math.min(1, at.arrive * 1.4) * (1 - flick),
      transform: [
        { translateX: at.x - s.R + dir * flick * s.R * 1.6 },
        { translateY: at.y - s.R - flick * s.R * 1.8 },
        { rotate: `${dir * flick * 70 - (1 - at.arrive) * 30}deg` },
        { scale: 0.6 + 0.4 * at.arrive + 0.25 * flick },
      ],
    };
  });
  return (
    <Animated.View style={[styles.abs, styles.face, { width: s.R * 2, height: s.R * 2 }, a]} pointerEvents="none">
      <Text style={{ fontSize: s.R * 0.95, lineHeight: s.R * 1.25 }}>{DUO[i].emoji}</Text>
    </Animated.View>
  );
}

function Letter({ ch, i, t, size }: { ch: string; i: number; t: SharedValue<number>; size: number }) {
  const a = useAnimatedStyle(() => {
    const start = ACT.word[0] + i * 70;
    const x = seg(t.value, [start, start + 520]);
    const e = overshoot(x);
    return {
      opacity: Math.min(1, x * 2.5),
      transform: [{ translateY: (1 - e) * size * 0.55 }, { rotate: `${(1 - e) * -10}deg` }, { scale: 0.85 + 0.15 * e }],
    };
  });
  return <Animated.Text style={[styles.letter, { fontSize: size, lineHeight: size * 1.1, letterSpacing: -size * 0.06 }, a]}>{ch}</Animated.Text>;
}

/** The wordmark's hot dot: falls in last and bounces, like a notification badge landing. */
function Dot({ t, size }: { t: SharedValue<number>; size: number }) {
  const a = useAnimatedStyle(() => {
    const x = seg(t.value, ACT.dot);
    const fall = x < 0.55 ? Math.pow(x / 0.55, 2) : 1 - Math.abs(Math.sin((x - 0.55) * Math.PI * 2.2)) * (1 - x) * 0.55;
    return {
      opacity: x > 0 ? 1 : 0,
      transform: [{ translateY: (1 - fall) * -size * 1.4 }, { scale: 1 + bump(seg(t.value, [ACT.dot[0] + 230, ACT.dot[1]])) * 0.35 }],
    };
  });
  return <Animated.View style={[styles.dot, { width: size * 0.24, height: size * 0.24, borderRadius: size, marginBottom: size * 0.2, marginLeft: size * 0.04 }, a]} />;
}

/* ----------------------------------------------------------------- intro */

export function Intro({ onDone, onReveal }: { onDone: () => void; /** Called as the intro starts to leave, so the screen beneath can start its own entrance. */ onReveal?: () => void }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const s = makeStage(width, height);
  const wordSize = Math.min(width * 0.15, 64);
  const wordTop = s.cy + s.ring * 1.9;

  const t = useSharedValue(0);
  /** 0 → 1 when skipped (or after the Reduce Motion still): a quick dissolve. */
  const skip = useSharedValue(0);
  /** Where the name sits, measured, so it can fly into the top bar. */
  const word = useSharedValue({ x: 0, y: 0, w: 0, h: 0 });
  const [skippable, setSkippable] = useState(true);
  const finished = useRef(false);
  const revealed = useRef(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    onDone();
  }, [onDone]);
  const reveal = useCallback(() => {
    if (revealed.current) return;
    revealed.current = true;
    setSkippable(false);
    onReveal?.();
  }, [onReveal]);
  const locked = useCallback(() => {
    haptic.tap();
  }, []);

  useEffect(() => {
    if (reduced) {
      // A still frame of the finished mark and name, held, then a fade.
      t.value = ACT.exit[0] - 1;
      holdTimer.current = setTimeout(() => {
        reveal();
        skip.value = withTiming(1, { duration: 400 }, (ok) => {
          if (ok) runOnJS(finish)();
        });
      }, REDUCED_HOLD);
    } else {
      t.value = withTiming(TOTAL, { duration: TOTAL, easing: Easing.linear }, (ok) => {
        if (ok) runOnJS(finish)();
      });
    }
    return () => {
      if (holdTimer.current) clearTimeout(holdTimer.current);
      mastheadHandoff.value = 0; // never leave the top bar's wordmark hidden
    };
    // Runs once, when the intro mounts.
  }, []);

  // The rings locking gets a light tap; the screen beneath starts as the name lifts off.
  useAnimatedReaction(
    () => t.value,
    (now, prev) => {
      // The top bar's wordmark stays hidden while ours flies, and is there, solid, as ours fades on landing.
      // It comes back a few frames before ours starts to fade, so a frame of lag never shows a gap.
      mastheadHandoff.value = now >= ACT.exit[0] && now < ACT.exit[1] - 120 && skip.value === 0 && !reduced ? 1 : 0;
      if (prev == null || reduced) return;
      if (prev < ACT.lock[0] && now >= ACT.lock[0]) runOnJS(locked)();
      if (prev < ACT.exit[0] && now >= ACT.exit[0]) runOnJS(reveal)();
    },
  );

  const leave = useCallback(() => {
    if (finished.current || revealed.current) return;
    if (holdTimer.current) clearTimeout(holdTimer.current);
    cancelAnimation(t);
    mastheadHandoff.value = 0;
    reveal();
    skip.value = withTiming(1, { duration: 380, easing: Easing.out(Easing.quad) }, (ok) => {
      if (ok) runOnJS(finish)();
    });
  }, [finish, reveal, skip, t]);

  /* --- the stage dissolves during the exit, revealing the screen beneath --- */
  const backdrop = useAnimatedStyle(() => ({ opacity: (1 - seg(t.value, [ACT.exit[0] + 60, ACT.exit[1] - 120])) * (1 - skip.value) }));
  const grain = useAnimatedStyle(() => ({ opacity: 0.5 * out(seg(t.value, ACT.glow)) }));

  /* --- the request: a dashed line, a heart, a lime yes --- */
  const lineProps = useAnimatedProps(() => {
    const l = lineEnds(t.value, s);
    const grow = inOut(seg(t.value, ACT.line));
    const gone = seg(t.value, [ACT.pull[0], ACT.pull[0] + 260]);
    return { x1: l.sx, y1: l.sy, x2: mix(l.sx, l.ex, grow), y2: mix(l.sy, l.ey, grow), strokeOpacity: grow > 0 ? 0.6 * (1 - gone) : 0 };
  });
  // The heart rides the line, hopping a little as it goes, like the one on a waiting request.
  const heart = useAnimatedStyle(() => {
    const x = seg(t.value, ACT.heart);
    const l = lineEnds(t.value, s);
    const e = inOut(x);
    return {
      opacity: x > 0 && x < 1 ? Math.min(1, x * 6, (1 - x) * 6) : 0,
      transform: [{ translateX: mix(l.sx, l.ex, e) - 14 }, { translateY: mix(l.sy, l.ey, e) - 16 - bump(x) * 16 }, { scale: 0.75 + 0.45 * bump(x) }],
    };
  });
  const yesPing = useAnimatedProps(() => {
    const x = seg(t.value, ACT.yes);
    const b = personAt(t.value, 1, s);
    return { cx: b.x, cy: b.y, r: b.r * (1.15 + 0.9 * out(x)), strokeOpacity: x > 0 && x < 1 ? 0.9 * (1 - x) : 0, strokeWidth: 3 * (1 - x) + 1 };
  });

  /* --- each person: a filled disc and a ring; the ring becomes half of the mark --- */
  const discProps = (i: number) => () => {
    "worklet";
    const at = personAt(t.value, i, s);
    const drain = seg(t.value, [ACT.pull[0] + 80, ACT.pull[0] + 520]);
    return { cx: at.x, cy: at.y, r: at.r * (1 - 0.15 * drain), fillOpacity: Math.min(1, at.arrive * 1.5) * (1 - drain) };
  };
  const vibeRingProps = (i: number) => () => {
    "worklet";
    const at = personAt(t.value, i, s);
    const lime = i === 1 ? bump(seg(t.value, ACT.yes)) : 0;
    return {
      cx: at.x,
      cy: at.y,
      r: (at.r + mix(s.R * 0.13, 0, at.p)) * (1 + 0.03 * at.breathe),
      strokeWidth: mix(3, s.stroke, at.p),
      strokeOpacity: Math.min(1, at.arrive * 1.5) * (1 - seg(t.value, [ACT.pull[0] + 300, ACT.pull[1]])) * (1 - lime * 0.8),
    };
  };
  const markRingProps = (i: number) => () => {
    "worklet";
    const at = personAt(t.value, i, s);
    const pop = bump(seg(t.value, ACT.lock));
    const lift = seg(t.value, [ACT.exit[0], ACT.exit[0] + 380]);
    return {
      cx: s.cx + (at.x - s.cx) * (1 + pop * 0.08),
      cy: at.y - lift * 26,
      r: at.r * (1 + pop * 0.07) * (1 - 0.35 * lift),
      strokeWidth: mix(3, s.stroke, at.p),
      strokeOpacity: seg(t.value, [ACT.pull[0] + 300, ACT.pull[1]]) * (1 - lift),
    };
  };
  const discA = useAnimatedProps(discProps(0));
  const discB = useAnimatedProps(discProps(1));
  const vibeA = useAnimatedProps(vibeRingProps(0));
  const vibeB = useAnimatedProps(vibeRingProps(1));
  const markA = useAnimatedProps(markRingProps(0));
  const markB = useAnimatedProps(markRingProps(1));
  const limeRing = useAnimatedProps(() => {
    const at = personAt(t.value, 1, s);
    return { cx: at.x, cy: at.y, r: at.r + s.R * 0.13, strokeOpacity: bump(seg(t.value, ACT.yes)) };
  });
  const bloom = useAnimatedProps(() => {
    const x = seg(t.value, [ACT.lock[0], ACT.lock[0] + 650]);
    return { r: s.ring * (1.6 + 2.6 * out(x)), strokeOpacity: x > 0 && x < 1 ? 0.5 * (1 - x) : 0 };
  });

  /* --- the name, which flies into the top bar, and the line under it --- */
  const nameGroup = useAnimatedStyle(() => {
    const g = word.value;
    if (!g.w) return { opacity: 0 };
    // It lands a moment before the end, holds, and only then hands over, so the two copies are
    // only ever both visible when they're exactly on top of each other.
    const x = pull(seg(t.value, [ACT.exit[0], ACT.exit[1] - 170]));
    const k = MASTHEAD.mark / wordSize;
    // Left edge at MASTHEAD.left, centred in the bar under the status bar.
    const dx = MASTHEAD.left + (g.w * k) / 2 - (g.x + g.w / 2);
    const dy = insets.top + MASTHEAD.height / 2 - (g.y + g.h / 2);
    return {
      opacity: (1 - seg(t.value, [ACT.exit[1] - 110, ACT.exit[1]])) * (1 - skip.value),
      transform: [{ translateX: dx * x }, { translateY: dy * x }, { scale: mix(1, k, x) }],
    };
  });
  const tag = useAnimatedStyle(() => {
    const x = out(seg(t.value, ACT.tag));
    const gone = seg(t.value, [ACT.exit[0], ACT.exit[0] + 260]);
    return { opacity: x * (1 - gone), transform: [{ translateY: (1 - x) * 12 - gone * 10 }] };
  });
  const bar = useAnimatedStyle(() => ({ transform: [{ scaleX: t.value / TOTAL }], opacity: (1 - seg(t.value, ACT.exit)) * (1 - skip.value) }));

  const sunset = VIBE[DUO[0].vibe];
  const lagoon = VIBE[DUO[1].vibe];
  const big = Math.max(width, height);
  const glowA: GlowPath = (now) => {
    "worklet";
    const g = out(seg(now, ACT.glow));
    const p = pull(seg(now, ACT.pull));
    return { x: mix(mix(0, s.Ax, g), s.cx - s.W * 0.12, p), y: mix(mix(s.H, s.Ay, g), s.cy, p), s: mix(0.6, 1, g) * mix(1, 0.78, p), o: 0.55 * g };
  };
  const glowB: GlowPath = (now) => {
    "worklet";
    const g = out(seg(now, ACT.glow));
    const p = pull(seg(now, ACT.pull));
    return { x: mix(mix(s.W, s.Bx, g), s.cx + s.W * 0.12, p), y: mix(mix(0, s.By, g), s.cy, p), s: mix(0.6, 1, g) * mix(1, 0.78, p), o: 0.5 * g };
  };
  const glowMark: GlowPath = (now) => {
    "worklet";
    const x = out(seg(now, [ACT.pull[0] + 200, ACT.lock[1]]));
    return { x: s.cx, y: s.cy, s: 0.4 + 0.6 * x + 0.1 * bump(seg(now, ACT.lock)), o: 0.42 * x };
  };

  return (
    <View style={[StyleSheet.absoluteFill, styles.root]} accessible accessibilityLabel="Kunect. Close, by choice.">
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.bg }, backdrop]} pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Glow t={t} size={big * 1.1} color={sunset.to} path={glowA} />
        <Glow t={t} size={big * 1.1} color={lagoon.to} path={glowB} />
        <Glow t={t} size={big * 0.9} color={BRAND.magenta} path={glowMark} />
        <Animated.View style={[StyleSheet.absoluteFill, grain]}>
          <Grain opacity={1} />
        </Animated.View>

        <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="introA" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={sunset.from} />
              <Stop offset="1" stopColor={sunset.to} />
            </LinearGradient>
            <LinearGradient id="introB" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={lagoon.from} />
              <Stop offset="1" stopColor={lagoon.to} />
            </LinearGradient>
            {/* The mark's gradient, laid across both rings where they lock (as in Logo.tsx). */}
            <LinearGradient id="introMark" gradientUnits="userSpaceOnUse" x1={s.cx - s.off - s.ring} y1={s.cy - s.ring} x2={s.cx + s.off + s.ring} y2={s.cy + s.ring}>
              <Stop offset="0" stopColor={BRAND.rose} />
              <Stop offset="0.55" stopColor={BRAND.magenta} />
              <Stop offset="1" stopColor={BRAND.violet} />
            </LinearGradient>
          </Defs>
          <AnimatedLine animatedProps={lineProps} stroke={c.text} strokeWidth={2} strokeDasharray="2 9" strokeLinecap="round" />
          <AnimatedCircle animatedProps={yesPing} fill="none" stroke={c.lime} />
          <AnimatedCircle animatedProps={bloom} cx={s.cx} cy={s.cy} fill="none" stroke={BRAND.rose} strokeWidth={1.5} />
          <AnimatedCircle animatedProps={discA} fill="url(#introA)" />
          <AnimatedCircle animatedProps={discB} fill="url(#introB)" />
          <AnimatedCircle animatedProps={vibeA} fill="none" stroke="url(#introA)" />
          <AnimatedCircle animatedProps={vibeB} fill="none" stroke="url(#introB)" />
          <AnimatedCircle animatedProps={limeRing} fill="none" stroke={c.lime} strokeWidth={3.5} />
          <AnimatedCircle animatedProps={markA} fill="none" stroke="url(#introMark)" />
          <AnimatedCircle animatedProps={markB} fill="none" stroke="url(#introMark)" />
        </Svg>

        <Face t={t} i={0} s={s} />
        <Face t={t} i={1} s={s} />
        <Animated.Text style={[styles.abs, styles.heart, heart]}>💗</Animated.Text>

        <Animated.View style={[styles.tag, { top: wordTop + wordSize * 1.3 }, tag]}>
          <GradientText serif variant="xl" colors={["#FFFFFF", "#FFC2DE", "#C9B6FF"]}>
            close, by choice
          </GradientText>
        </Animated.View>
      </Animated.View>

      {/* The name sits outside the backdrop: it's the one thing that stays, flying into the top bar. */}
      <View style={[styles.nameRow, { top: wordTop }]} pointerEvents="none">
        <Animated.View
          style={[styles.name, nameGroup]}
          onLayout={(e) => {
            const { x, width: w, height: h } = e.nativeEvent.layout;
            word.value = { x, y: wordTop, w, h };
          }}
        >
          {WORD.split("").map((ch, i) => (
            <Letter key={i} ch={ch} i={i} t={t} size={wordSize} />
          ))}
          <Dot t={t} size={wordSize} />
        </Animated.View>
      </View>

      <Animated.View style={[styles.progress, bar]} pointerEvents="none">
        <Svg width="100%" height={2}>
          <Defs>
            <LinearGradient id="introBar" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={BRAND.rose} />
              <Stop offset="1" stopColor={BRAND.violet} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height={2} fill="url(#introBar)" />
        </Svg>
      </Animated.View>

      {skippable && (
        <Pressable accessibilityRole="button" accessibilityLabel="Skip intro" onPress={leave} hitSlop={12} style={[styles.skip, { bottom: insets.bottom + space[5], borderColor: c.border }]}>
          <Text variant="sm" weight="medium" tone="secondary">
            Skip intro
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { zIndex: 100 },
  abs: { position: "absolute", left: 0, top: 0 },
  face: { alignItems: "center", justifyContent: "center" },
  heart: { fontSize: 24 },
  nameRow: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  name: { flexDirection: "row", alignItems: "flex-end" },
  letter: { fontFamily: FONT.heavy, color: c.text },
  dot: { backgroundColor: BRAND.rose, shadowColor: BRAND.rose, shadowOpacity: 0.8, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
  tag: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  progress: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2, transformOrigin: "left" },
  skip: { position: "absolute", right: space[5], paddingVertical: space[2], paddingHorizontal: space[4], borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth, backgroundColor: "rgba(10,9,14,0.55)" },
});
