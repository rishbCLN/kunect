/*
 * The intro. A loose, cubist composition of shapes drifts on an empty canvas; then everything
 * is pulled to the centre. Two of the shapes become the two linked rings of the logo, the rest
 * are absorbed, and the name sets itself underneath. Then the screen lifts away.
 *
 * Plays once per install (App.tsx decides), can be skipped with the button or a tap on it,
 * and becomes a short, still fade when the phone asks for reduced motion.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Pattern, Polygon, RadialGradient, Rect, Stop } from "react-native-svg";
import { Text } from "../components/ui/Text";
import { ease } from "../lib/motion";
import { BRAND, FONT, radius, space, useTheme } from "../lib/theme";

const ACircle = Animated.createAnimatedComponent(Circle);

/** Stage units: the composition is drawn on a 560 × 560 grid centred on (0, 0). */
const GRID = 560;
const CENTRE = { x: 0, y: -40 };
const MS = { abstract: 1300, resolve: 850, title: 1500, exit: 600, reducedHold: 1300 };
const WORD = "kunect";

/* ------------------------------------------------------------------ shapes */

interface ShapeDef {
  x: number;
  y: number;
  rotate: number;
  sway: number;
  /** Size of the shape's own little canvas, in stage units. */
  box: number;
  draw: (fg: string) => ReactNode;
}

const SHAPES: ShapeDef[] = [
  { x: -150, y: -150, rotate: -24, sway: 10, box: 150, draw: () => <Path d="M-72 0 A72 72 0 0 1 72 0 Z" fill="url(#fill)" /> },
  {
    x: 100,
    y: 145,
    rotate: 0,
    sway: -14,
    box: 130,
    draw: (fg) => (
      <>
        <Circle r={62} fill="url(#hatch)" />
        <Circle r={62} fill="none" stroke={fg} strokeOpacity={0.5} strokeWidth={1.25} />
      </>
    ),
  },
  { x: -4, y: -200, rotate: 14, sway: -18, box: 100, draw: (fg) => <Polygon points="0,-44 40,26 -40,26" fill="none" stroke={fg} strokeWidth={2} strokeLinejoin="round" /> },
  { x: 206, y: 178, rotate: -28, sway: 8, box: 175, draw: (fg) => <Rect x={-84} y={-8} width={168} height={16} rx={8} fill={fg} /> },
  { x: -258, y: -24, rotate: 0, sway: 0, box: 24, draw: () => <Circle r={9} fill={BRAND.rose} /> },
  { x: -64, y: 196, rotate: 200, sway: 16, box: 130, draw: () => <Path d="M0 0 L58 0 A58 58 0 0 1 0 58 Z" fill={BRAND.magenta} /> },
  { x: -88, y: -34, rotate: 0, sway: 45, box: 24, draw: (fg) => <Path d="M-9 0 H9 M0 -9 V9" stroke={fg} strokeWidth={2} strokeLinecap="round" /> },
];

function Defsets({ fg }: { fg: string }) {
  return (
    <Defs>
      <LinearGradient id="fill" x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor={BRAND.rose} />
        <Stop offset="1" stopColor={BRAND.violet} />
      </LinearGradient>
      <Pattern id="hatch" width={7} height={7} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <Line x1={0} y1={0} x2={0} y2={7} stroke={fg} strokeOpacity={0.55} strokeWidth={1.4} />
      </Pattern>
    </Defs>
  );
}

/** One abstract shape: springs in, sways, then is pulled to the centre and absorbed. */
function Shape({ def, index, unit, phase, fg }: { def: ShapeDef; index: number; unit: number; phase: SharedValue<number>; fg: string }) {
  const enter = useSharedValue(0);
  const sway = useSharedValue(0);

  useEffect(() => {
    enter.value = withDelay(50 + index * 60, withSpring(1, { damping: 14, stiffness: 90, mass: 0.9 }));
    sway.value = withRepeat(withTiming(1, { duration: 2600 + (index % 3) * 500, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [enter, sway, index]);

  const style = useAnimatedStyle(() => {
    // phase: 0 while floating, 1 once pulled in.
    const p = phase.value;
    const start = 1.35 - 0.35 * enter.value;
    const x = (def.x * start) * (1 - p) + CENTRE.x * p;
    const y = (def.y * start) * (1 - p) + CENTRE.y * p - sway.value * 6 * (1 - p);
    return {
      opacity: enter.value * (1 - p),
      transform: [
        { translateX: x * unit },
        { translateY: y * unit },
        { rotate: `${def.rotate - 40 * (1 - enter.value) + def.sway * sway.value + 120 * p}deg` },
        { scale: (0.4 + 0.6 * enter.value) * (1 - p) },
      ],
    };
  });

  const px = def.box * unit;
  return (
    <Animated.View style={[styles.shape, { width: px, height: px, marginLeft: -px / 2, marginTop: -px / 2 }, style]}>
      <Svg width={px} height={px} viewBox={`${-def.box / 2} ${-def.box / 2} ${def.box} ${def.box}`}>
        <Defsets fg={fg} />
        {def.draw(fg)}
      </Svg>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ title */

function Letter({ ch, i, show, reduced, size, color }: { ch: string; i: number; show: SharedValue<number>; reduced: boolean; size: number; color: string }) {
  const style = useAnimatedStyle(() => {
    const t = Math.max(0, Math.min(1, show.value * 1.6 - i * 0.1));
    const eased = 1 - Math.pow(1 - t, 3);
    return {
      opacity: eased,
      transform: reduced ? [] : [{ translateY: (1 - eased) * 28 }, { translateX: (i - 2.5) * 22 * (1 - eased) }],
    };
  });
  return <Animated.Text style={[styles.letter, { fontSize: size, lineHeight: size * 1.15, letterSpacing: -size * 0.06, color }, style]}>{ch}</Animated.Text>;
}

/* ------------------------------------------------------------------ intro */

export function Intro({ onDone, onReveal }: { onDone: () => void; /** Called as the intro starts to leave, so the screen beneath can start its own entrance. */ onReveal?: () => void }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const S = Math.min(width * 0.82, height * 0.7, 600);
  const unit = S / GRID;

  const phase = useSharedValue(0); // shapes: 0 floating, 1 absorbed
  const morph = useSharedValue(0); // rings: 0 abstract, 1 locked as the logo
  const ringIn = useSharedValue(0);
  const line = useSharedValue(0);
  const title = useSharedValue(0);
  const exit = useSharedValue(0);
  const progress = useSharedValue(0);
  const [skippable, setSkippable] = useState(true);
  const done = useRef(false);
  const left = useRef(false);
  // Every timer the intro starts, so skipping or unmounting can't leave one to fire later
  // (a late `leave` would reveal the screen beneath during a replay of the intro).
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    onDone();
  }, [onDone]);

  const leave = useCallback(() => {
    if (left.current) return;
    left.current = true;
    setSkippable(false);
    onReveal?.();
    progress.value = withTiming(1, { duration: MS.exit });
    exit.value = withTiming(1, { duration: MS.exit, easing: ease.pull }, (ok) => {
      if (ok) runOnJS(finish)();
    });
  }, [exit, finish, progress, onReveal]);

  const setTitle = useCallback(() => {
    if (left.current) return;
    progress.value = withTiming(0.85, { duration: MS.title, easing: Easing.linear });
    title.value = withTiming(1, { duration: 900, easing: ease.standard });
    later(leave, MS.title);
  }, [leave, later, progress, title]);

  useEffect(() => {
    if (reduced) {
      title.value = withTiming(1, { duration: 400 });
      morph.value = 1;
      ringIn.value = withTiming(1, { duration: 400 });
      progress.value = withTiming(1, { duration: MS.reducedHold });
      later(leave, MS.reducedHold);
      return;
    }
    line.value = withTiming(1, { duration: 1100, easing: ease.standard });
    ringIn.value = withDelay(100, withSpring(1, { damping: 12, stiffness: 80 }));
    progress.value = withTiming(0.3, { duration: MS.abstract, easing: Easing.linear });
    later(() => {
      if (left.current) return; // skipped: don't start the next act under the exit
      progress.value = withTiming(0.5, { duration: MS.resolve, easing: Easing.linear });
      phase.value = withTiming(1, { duration: 700, easing: ease.pull });
      line.value = withTiming(0, { duration: 500, easing: ease.pull });
      // The name waits until the rings have actually locked, so it never sets under moving shapes.
      morph.value = withTiming(1, { duration: MS.resolve, easing: ease.pull }, (ok) => {
        if (ok) runOnJS(setTitle)();
      });
    }, MS.abstract);
    // Runs once, when the intro mounts; the values it uses don't change.
  }, []);

  // The two rings: one solid rose disc and one dashed violet ring become the logo.
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const ringA = useAnimatedProps(() => ({
    cx: mix(-178, CENTRE.x - 14, morph.value),
    cy: mix(88, CENTRE.y, morph.value),
    r: mix(74 * ringIn.value, 26, morph.value),
    fillOpacity: 1 - morph.value,
    strokeWidth: 10 * morph.value,
  }));
  const ringBSolid = useAnimatedProps(() => ({
    cx: mix(158, CENTRE.x + 14, morph.value),
    cy: mix(-96, CENTRE.y, morph.value),
    r: mix(118 * ringIn.value, 26, morph.value),
    strokeWidth: mix(2.5, 10, morph.value),
    strokeOpacity: morph.value,
  }));
  const ringBDashed = useAnimatedProps(() => ({
    cx: mix(158, CENTRE.x + 14, morph.value),
    cy: mix(-96, CENTRE.y, morph.value),
    r: mix(118 * ringIn.value, 26, morph.value),
    strokeOpacity: 1 - morph.value,
  }));

  const lineStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: line.value }], opacity: 0.22 }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: 0.35 + 0.65 * phase.value, transform: [{ scale: 0.85 + 0.15 * phase.value }] }));
  const ruleStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: Math.max(0, Math.min(1, title.value * 1.4 - 0.3)) }] }));
  const tagStyle = useAnimatedStyle(() => {
    const t = Math.max(0, Math.min(1, title.value * 1.6 - 0.6));
    return { opacity: t, transform: [{ translateY: (1 - t) * 8 }] };
  });
  const stageStyle = useAnimatedStyle(() => ({ opacity: 1 - exit.value, transform: [{ scale: 1 + exit.value * 0.06 }] }));
  const rootStyle = useAnimatedStyle(() => ({ opacity: 1 - Math.max(0, exit.value - 0.4) / 0.6 }));
  const barStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: progress.value }] }));

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.root, { backgroundColor: c.bg }, rootStyle]} accessibilityLabel="Kunect. Close, by choice.">
      <Animated.View style={[styles.stage, { width: S, height: S }, stageStyle]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Animated.View style={[StyleSheet.absoluteFill, glowStyle]}>
          <Svg width={S} height={S}>
            <Defs>
              <RadialGradient id="glow" cx="50%" cy="43%" r="50%">
                <Stop offset="0" stopColor={c.brand} stopOpacity={0.14} />
                <Stop offset="1" stopColor={c.brand} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect width={S} height={S} fill="url(#glow)" />
          </Svg>
        </Animated.View>

        {!reduced && <Animated.View style={[styles.hairline, { backgroundColor: c.text, width: S * 1.5, left: -S * 0.25 }, lineStyle]} />}

        {!reduced && SHAPES.map((s, i) => <Shape key={i} def={s} index={i} unit={unit} phase={phase} fg={c.text} />)}

        <Svg width={S} height={S} viewBox={`${-GRID / 2} ${-GRID / 2} ${GRID} ${GRID}`} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id="ring" gradientUnits="userSpaceOnUse" x1={-44} y1={-70} x2={44} y2={-10}>
              <Stop offset="0" stopColor={BRAND.rose} />
              <Stop offset="0.55" stopColor={BRAND.magenta} />
              <Stop offset="1" stopColor={BRAND.violet} />
            </LinearGradient>
          </Defs>
          <ACircle animatedProps={ringA} fill={BRAND.rose} stroke="url(#ring)" />
          <ACircle animatedProps={ringBDashed} fill="none" stroke={BRAND.violet} strokeWidth={2.5} strokeDasharray="3 11" strokeLinecap="round" />
          <ACircle animatedProps={ringBSolid} fill="none" stroke="url(#ring)" />
        </Svg>

        <View style={[styles.title, { top: S * 0.53 }]}>
          <View style={styles.word}>
            {WORD.split("").map((ch, i) => (
              <Letter key={i} ch={ch} i={i} show={title} reduced={reduced} size={S * 0.125} color={c.text} />
            ))}
          </View>
          <Animated.View style={[styles.rule, ruleStyle]}>
            <Svg width={48} height={2}>
              <Defs>
                <LinearGradient id="rule" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={BRAND.rose} />
                  <Stop offset="1" stopColor={BRAND.violet} />
                </LinearGradient>
              </Defs>
              <Rect width={48} height={2} rx={1} fill="url(#rule)" />
            </Svg>
          </Animated.View>
          <Animated.View style={tagStyle}>
            <Text variant="lg" serif tone="secondary" style={styles.tagline}>
              close, by choice
            </Text>
          </Animated.View>
        </View>
      </Animated.View>

      <Animated.View style={[styles.progress, barStyle]} pointerEvents="none">
        <Svg width="100%" height={2}>
          <Defs>
            <LinearGradient id="bar" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={BRAND.rose} />
              <Stop offset="1" stopColor={BRAND.violet} />
            </LinearGradient>
          </Defs>
          <Rect width="100%" height={2} fill="url(#bar)" />
        </Svg>
      </Animated.View>

      {skippable && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Skip intro"
          onPress={leave}
          hitSlop={12}
          style={[styles.skip, { bottom: insets.bottom + space[5], borderColor: c.border, backgroundColor: c.surface }]}
        >
          <Text variant="sm" weight="medium" tone="secondary">
            Skip intro
          </Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: "center", justifyContent: "center", zIndex: 100 },
  stage: { alignItems: "center", justifyContent: "center" },
  shape: { position: "absolute", left: "50%", top: "50%" },
  hairline: { position: "absolute", top: "50%", height: StyleSheet.hairlineWidth * 2 },
  title: { position: "absolute", left: 0, right: 0, alignItems: "center", gap: space[3] },
  word: { flexDirection: "row" },
  letter: { fontFamily: FONT.heavy },
  rule: { width: 48, height: 2 },
  tagline: { letterSpacing: 0 },
  progress: { position: "absolute", left: 0, right: 0, bottom: 0, height: 2, transformOrigin: "left" },
  skip: { position: "absolute", right: space[5], paddingVertical: space[2], paddingHorizontal: space[4], borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth },
});
