// Kunect's motion system: every duration, curve, spring and entrance in the app comes from here,
// so things move with one personality. DESIGN.md (section 5) explains when to use which.
//
// Rules
// - Movement runs on the UI thread (Reanimated worklets), never in JS timers.
// - Springs for anything the finger touches or that "arrives"; timing curves for fades and
//   for things that must end at an exact moment (countdowns, the intro).
// - Everything respects the phone's Reduce Motion setting: springs and entrances become short
//   fades or jumps (ReduceMotion.System), and looping decoration stops (useReducedMotion).
import * as Haptics from "expo-haptics";
import {
  Easing,
  FadeIn,
  FadeOut,
  Keyframe,
  LinearTransition,
  ReduceMotion,
  withDelay,
  withSpring,
  withTiming,
  type EntryAnimationsValues,
  type EntryExitAnimationFunction,
  type ExitAnimationsValues,
  type WithSpringConfig,
} from "react-native-reanimated";

/** Durations in ms. */
export const dur = { instant: 90, fast: 140, base: 220, slow: 340, slower: 520 } as const;

export const ease = {
  /** Most UI movement: quick start, gentle settle. */
  standard: Easing.bezier(0.2, 0, 0, 1),
  /** Things entering: arrive fast, land softly. */
  decelerate: Easing.bezier(0, 0, 0, 1),
  /** Things leaving: ease away and get out of the way. */
  accelerate: Easing.bezier(0.3, 0, 1, 1),
  /** A little overshoot, for things that "arrive". */
  emphasized: Easing.bezier(0.3, 0, 0, 1.2),
  /** Slow start, decisive arrival: things pulled together. */
  pull: Easing.bezier(0.7, 0, 0.2, 1),
};

const sys = { reduceMotion: ReduceMotion.System } as const;

/** Spring presets. Higher stiffness = faster; lower damping = more bounce. */
export const springs = {
  /** Finger down: immediate, no wobble. */
  press: { damping: 26, stiffness: 520, mass: 0.6, ...sys },
  /** Finger up: springs back with a small, satisfying bounce. */
  release: { damping: 12, stiffness: 340, mass: 0.7, ...sys },
  /** Selection indicators, toggles, tabs. */
  snappy: { damping: 20, stiffness: 300, mass: 0.8, ...sys },
  /** Sheets, panels, the profile. Calm and weighty. */
  gentle: { damping: 24, stiffness: 190, mass: 1, ...sys },
  /** Stickers, badges, things that pop in. */
  bouncy: { damping: 9, stiffness: 230, mass: 0.8, ...sys },
  /** Shared elements flying between screens. */
  hero: { damping: 22, stiffness: 170, mass: 1, ...sys },
} satisfies Record<string, WithSpringConfig>;

/**
 * Press physics: how a tappable surface reacts to a finger. Read by `usePressPhysics`.
 * The numbers are small on purpose; a press should feel physical, never wobbly.
 */
export const press = {
  /** How far a pill sinks under the finger (1 = no change). */
  scale: 0.965,
  /** Most tilt (degrees) a surface takes toward the finger. Wide pills tilt less. */
  tiltX: 7,
  tiltY: 9,
  /** Tilt budget in "degree-points": tiltY = min(tiltY, tiltBudget / width). */
  tiltBudget: 1100,
  /** How far (points) the surface follows a finger that drags while pressed, after rubber-banding. */
  pull: 10,
  /** How much the surface stretches along the drag at full pull. */
  stretch: 0.045,
  /** Outside the edges by this much, the press lets go (matches Pressable's own retention). */
  retain: { top: 20, left: 20, right: 20, bottom: 30 },
  /** Touch light: how long it takes to bloom in, and the commit flash that spreads from it. */
  lightIn: 90,
  flash: 420,
  /** Perspective for press tilts: lower = deeper 3D. */
  perspective: 600,
} as const;

/**
 * iOS-style rubber band: the further you pull, the less it follows, and it never passes `limit`.
 * `d` is the raw distance, `dim` the size it's measured against.
 */
export function rubber(d: number, limit: number, dim: number): number {
  "worklet";
  const c = 0.55;
  const r = (1 - 1 / ((Math.abs(d) * c) / dim + 1)) * limit;
  return d < 0 ? -r : r;
}

/**
 * Liquid selection: a highlight that moves between options travels with its leading edge on
 * a stiff spring and its trailing edge on a loose one, so it stretches toward where it's going
 * and then settles. Used by useLiquidRect (pickers) and the code input's focus ring.
 */
export const liquid = {
  lead: { damping: 22, stiffness: 500, mass: 0.6, ...sys },
  trail: { damping: 19, stiffness: 200, mass: 0.85, ...sys },
} satisfies Record<string, WithSpringConfig>;

/** Kept for older call sites: the press/release pair. */
export const spring = springs.press;
export const softSpring = springs.gentle;

/** Delay for the i-th item of a list that enters one after another. Capped so long lists don't drag. */
export const stagger = (i: number, step = 55, start = 0) => start + Math.min(i, 7) * step;

/**
 * Entrance and exit presets: spring-driven, in 3D. Things don't slide in flat; they rise
 * toward you out of a slight tilt (like a card being lifted to face you), swing in on a hinge,
 * or pop with a turn, and the spring decides when they settle, so a staggered group lands as a
 * cascade rather than a row of identical fades. Opacity alone is on a short curve.
 * Reduce Motion: the movement is skipped (springs jump) and only a short fade remains.
 */
type Pose = { x?: number; y?: number; rx?: number; ry?: number; rot?: number; s?: number };

/** Entrance tilt budget in "degree-points": tilt = min(tilt, budget / size). */
const TILT_BUDGET = 2400;

function arrive(delay: number, from: Pose, spring: WithSpringConfig): EntryExitAnimationFunction {
  const { x = 0, y = 0, rot = 0, s = 1 } = from;
  return (values: EntryAnimationsValues) => {
    "worklet";
    // Big things tilt less, so every element's far edge travels about the same depth.
    const rx = Math.sign(from.rx ?? 0) * Math.min(Math.abs(from.rx ?? 0), TILT_BUDGET / Math.max(1, values.targetHeight));
    const ry = Math.sign(from.ry ?? 0) * Math.min(Math.abs(from.ry ?? 0), TILT_BUDGET / Math.max(1, values.targetWidth));
    const go = <T extends number | string>(v: T) => withDelay(delay, withSpring(v, spring));
    return {
      initialValues: {
        opacity: 0,
        transform: [{ perspective: 800 }, { translateX: x }, { translateY: y }, { rotateX: `${rx}deg` }, { rotateY: `${ry}deg` }, { rotate: `${rot}deg` }, { scale: s }],
      },
      animations: {
        opacity: withDelay(delay, withTiming(1, { duration: dur.base, easing: ease.decelerate })),
        transform: [
          { perspective: withTiming(800, { duration: 0 }) },
          { translateX: go(0) },
          { translateY: go(0) },
          { rotateX: go("0deg") },
          { rotateY: go("0deg") },
          { rotate: go("0deg") },
          { scale: go(1) },
        ],
      },
    };
  };
}

function depart(to: Pose, duration: number): EntryExitAnimationFunction {
  const { x = 0, y = 0, rot = 0, s = 1 } = to;
  return (values: ExitAnimationsValues) => {
    "worklet";
    const rx = Math.sign(to.rx ?? 0) * Math.min(Math.abs(to.rx ?? 0), TILT_BUDGET / Math.max(1, values.currentHeight));
    const ry = Math.sign(to.ry ?? 0) * Math.min(Math.abs(to.ry ?? 0), TILT_BUDGET / Math.max(1, values.currentWidth));
    const go = <T extends number | string>(v: T) => withTiming(v, { duration, easing: ease.accelerate, reduceMotion: ReduceMotion.System });
    return {
      initialValues: {
        opacity: 1,
        transform: [{ perspective: 800 }, { translateX: 0 }, { translateY: 0 }, { rotateX: "0deg" }, { rotateY: "0deg" }, { rotate: "0deg" }, { scale: 1 }],
      },
      animations: {
        opacity: withTiming(0, { duration, easing: ease.accelerate }),
        transform: [
          { perspective: withTiming(800, { duration: 0 }) },
          { translateX: go(x) },
          { translateY: go(y) },
          { rotateX: go(`${rx}deg`) },
          { rotateY: go(`${ry}deg`) },
          { rotate: go(`${rot}deg`) },
          { scale: go(s) },
        ],
      },
    };
  };
}

const entrance = {
  rise: { damping: 18, stiffness: 170, mass: 1, ...sys },
  swing: { damping: 17, stiffness: 160, mass: 1, ...sys },
  drop: { damping: 18, stiffness: 200, mass: 1, ...sys },
} satisfies Record<string, WithSpringConfig>;

export const enter = {
  /** Rises toward you out of a slight backward tilt: stages, cards, text blocks, list rows. */
  up: (i = 0, start = 0) => arrive(stagger(i, 60, start), { y: 22, rx: 16, s: 0.97 }, entrance.rise),
  /** Swings in from the right on a hinge: items of a side-scrolling row. */
  right: (i = 0, start = 0) => arrive(stagger(i, 55, start), { x: 46, ry: -24, s: 0.94 }, entrance.swing),
  /** Drops down from above, tipping forward into place: banners, notices. */
  down: (i = 0) => arrive(stagger(i), { y: -18, rx: -14 }, entrance.drop),
  /** Pops in with a turn and a bounce: stickers, badges, tiles. */
  pop: (i = 0, start = 0) => arrive(stagger(i, 70, start), { s: 0.4, rot: -14 }, springs.bouncy),
  /** Just fades in (for placeholders that shouldn't draw attention). */
  fade: (delay = 0) => FadeIn.delay(delay).duration(dur.base).reduceMotion(ReduceMotion.System),
};

export const exit = {
  /** Lifts away, tipping back, and fades: the stage you're leaving. */
  up: () => depart({ y: -12, rx: -10, s: 0.97 }, dur.fast),
  fade: () => FadeOut.duration(dur.fast).reduceMotion(ReduceMotion.System),
};

/** Smooth re-layout when something above grows or shrinks. */
export const layout = () => LinearTransition.springify().damping(22).stiffness(220).reduceMotion(ReduceMotion.System);

/**
 * Haptics, matched to what happened. Every call is fire-and-forget: a phone without a
 * vibration motor (or the web preview) simply does nothing.
 */
export const haptic = {
  /** A light tick: selection changed, a chip toggled. */
  select: () => Haptics.selectionAsync().catch(() => {}),
  /** Any ordinary tap on a button. */
  tap: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}),
  /** The loud buttons: send, accept, pause. */
  firm: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {}),
  /** A sheet snapping open or shut, a card landing. */
  thud: () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {}),
  success: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}),
  warning: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}),
  error: () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {}),
};

/** A whole screen arriving: fades in while settling from slightly larger. */
export const screenIn = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 1.05 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: ease.decelerate },
})
  .duration(dur.slower)
  .reduceMotion(ReduceMotion.System);

/** A whole screen leaving: sinks back and fades. */
export const screenOut = new Keyframe({
  0: { opacity: 1, transform: [{ scale: 1 }] },
  100: { opacity: 0, transform: [{ scale: 0.94 }], easing: ease.accelerate },
})
  .duration(dur.slow)
  .reduceMotion(ReduceMotion.System);

/** The profile arriving over home: a quick fade, so the flying avatar carries the motion. */
export const profileIn = new Keyframe({
  0: { opacity: 0 },
  100: { opacity: 1, easing: ease.decelerate },
})
  .duration(dur.base)
  .reduceMotion(ReduceMotion.System);

/** A big backdrop settling into place: slightly zoomed in, it eases back as it fades up. */
export const backdropIn = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 1.18 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing: ease.decelerate },
})
  .duration(dur.slower + 200)
  .reduceMotion(ReduceMotion.System);

/** A sticker flipping over to show its other side (state changes like live and paused). */
export const flipIn = new Keyframe({
  0: { opacity: 0, transform: [{ perspective: 400 }, { rotateY: "-90deg" }, { scale: 0.8 }] },
  60: { opacity: 1, transform: [{ perspective: 400 }, { rotateY: "12deg" }, { scale: 1.05 }], easing: ease.decelerate },
  100: { opacity: 1, transform: [{ perspective: 400 }, { rotateY: "0deg" }, { scale: 1 }], easing: ease.standard },
})
  .duration(dur.slower)
  .reduceMotion(ReduceMotion.System);
