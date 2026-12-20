// Small building blocks used across screens: panels, chips, stickers, the pair pill,
// the live/paused pill and banners.
import { Feather } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Easing, interpolateColor, Keyframe, LinearTransition, ReduceMotion, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { dur, ease } from "../../lib/motion";
import { c, radius, space, VIBE, vibeOf } from "../../lib/theme";
import { Avatar, type AvatarPerson } from "./Avatar";
import { Text } from "./Text";
import { Grain } from "./Texture";

/** The main container: a dark, slightly lifted, rounded panel with a hairline edge. */
export function Panel({ children, style, padded = true }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean }) {
  return <View style={[styles.panel, padded && styles.panelPad, style]}>{children}</View>;
}

/** A panel filled with a gradient and grain: for the cards that should feel like objects. */
export function GradientPanel({
  colors,
  children,
  style,
  grain = 0.55,
}: {
  colors: readonly [string, string, ...string[]];
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  grain?: number;
}) {
  return (
    <View style={[styles.gpanel, style]}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Grain opacity={grain} />
      {children}
    </View>
  );
}

/** A section heading in the style of the reference: big title, muted side label, optional action. */
export function SectionTitle({ title, aside, action }: { title: string; aside?: string; action?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <View style={styles.sectionLeft}>
        <Text variant="lg" weight="bold" accessibilityRole="header">
          {title}
        </Text>
        {aside && (
          <Text variant="sm" tone="muted" numberOfLines={1}>
            {aside}
          </Text>
        )}
      </View>
      {action}
    </View>
  );
}

/** A small rounded label, optionally with an emoji or a colored dot. */
export function Chip({ children, emoji, dot, tone = "glass", style }: { children: string; emoji?: string; dot?: string; tone?: "glass" | "lime" | "brand" | "warning" | "light"; style?: StyleProp<ViewStyle> }) {
  const bg = { glass: c.glassStrong, lime: c.limeSoft, brand: c.brandSoft, warning: c.warningSoft, light: "rgba(255,255,255,0.88)" }[tone];
  const fg = { glass: c.text, lime: c.lime, brand: c.brand, warning: c.warning, light: "#16131C" }[tone];
  return (
    <View style={[styles.chip, { backgroundColor: bg }, style]}>
      {emoji && <Text variant="xs">{emoji}</Text>}
      {dot && <View style={[styles.chipDot, { backgroundColor: dot }]} />}
      <Text variant="xs" weight="semibold" style={{ color: fg }} numberOfLines={1}>
        {children}
      </Text>
    </View>
  );
}

/** An emoji on a white rounded square with a thick edge, tilted like a sticker on a laptop. */
export function Sticker({ emoji, size = 44, tilt = -10, style }: { emoji: string; size?: number; tilt?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[styles.sticker, { width: size, height: size, borderRadius: size * 0.3, transform: [{ rotate: `${tilt}deg` }] }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text style={{ fontSize: size * 0.56, lineHeight: size * 0.7 }}>{emoji}</Text>
    </View>
  );
}

/** Two people as one object: overlapping avatars on a pill filled with both their colors. */
export function PairPill({ a, b, size = 64, dim }: { a: AvatarPerson; b: AvatarPerson; size?: number; dim?: boolean }) {
  const va = VIBE[vibeOf(a)];
  const vb = VIBE[vibeOf(b)];
  const pad = size * 0.09;
  const overlap = size * 0.28;
  return (
    <View style={[styles.pairPill, { height: size + pad * 2, paddingHorizontal: pad, borderRadius: size, opacity: dim ? 0.55 : 1 }]} accessibilityLabel={`${a.name} and ${b.name}`}>
      <LinearGradient colors={[va.to, vb.from]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={[StyleSheet.absoluteFill, { borderRadius: size }]} />
      <Avatar person={a} size={size} />
      <View style={{ marginLeft: -overlap, borderRadius: size, borderWidth: 3, borderColor: vb.from }}>
        <Avatar person={b} size={size - 6} />
      </View>
    </View>
  );
}

export type PillTone = "live" | "paused" | "waiting" | "neutral" | "danger";

/**
 * A short state label. "live" and "waiting" send out a halo, so sharing is always noticeable.
 * Changing state (live to paused, say) doesn't swap colours in one frame: the pill and dot blend
 * to the new colour, the label rolls to the new word, and the pill's width follows on a spring.
 * Reduce Motion: colours still blend; the word just changes.
 */
export function StatusPill({ tone, children, style }: { tone: PillTone; children: string; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const color = { live: c.lime, paused: c.warning, waiting: c.brand, neutral: c.text2, danger: c.danger }[tone];
  const bg = { live: c.limeSoft, paused: c.warningSoft, waiting: c.brandSoft, neutral: c.glassStrong, danger: c.dangerSoft }[tone];
  const pulse = useSharedValue(0);
  const blend = useSharedValue(1);
  const from = useRef({ color, bg });
  const to = useRef({ color, bg });

  useEffect(() => {
    if ((tone === "live" || tone === "waiting" || tone === "danger") && !reduced) pulse.value = withRepeat(withTiming(1, { duration: 1700, easing: Easing.out(Easing.quad) }), -1, false);
    else pulse.value = 0;
  }, [tone, reduced, pulse]);

  useEffect(() => {
    if (to.current.color === color) return;
    from.current = to.current;
    to.current = { color, bg };
    blend.value = 0;
    blend.value = withTiming(1, { duration: dur.slow, easing: ease.standard });
  }, [color, bg, blend]);

  // The label rolls: the old word lifts out, then the new one rises in from below.
  const [word, setWord] = useState(children);
  const roll = useSharedValue(0); // 0 resting, -1 gone up, 1 waiting below
  useEffect(() => {
    if (children === word) return;
    if (reduced) return setWord(children);
    roll.value = withTiming(-1, { duration: dur.fast, easing: ease.accelerate }, (done) => {
      if (!done) return;
      runOnJS(setWord)(children);
      roll.value = 1;
      roll.value = withTiming(0, { duration: dur.base, easing: ease.decelerate });
    });
  }, [children]);
  const label = useAnimatedStyle(() => ({ opacity: 1 - Math.abs(roll.value), transform: [{ translateY: roll.value * 9 }] }));

  const fc = from.current;
  const halo = useAnimatedStyle(() => ({ opacity: 0.6 * (1 - pulse.value), transform: [{ scale: 1 + pulse.value * 1.8 }] }));
  const pill = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(blend.value, [0, 1], [fc.bg, bg]) }));
  const dot = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(blend.value, [0, 1], [fc.color, color]) }));

  return (
    <Animated.View
      layout={LinearTransition.springify().damping(22).stiffness(260).reduceMotion(ReduceMotion.System)}
      style={[styles.pill, style, pill]}
      accessibilityRole="text"
      accessibilityLabel={children}
    >
      <View style={styles.dotWrap}>
        {(tone === "live" || tone === "waiting") && <Animated.View style={[styles.dot, styles.halo, { backgroundColor: color }, halo]} />}
        <Animated.View style={[styles.dot, dot]} />
      </View>
      <View style={styles.word}>
        <Animated.View style={label}>
          <Text variant="xs" weight="bold" style={{ color }}>
            {word}
          </Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

type BannerTone = "info" | "warning" | "danger" | "success";
const BANNER_ICON: Record<BannerTone, keyof typeof Feather.glyphMap> = { info: "info", warning: "alert-triangle", danger: "wifi-off", success: "check-circle" };

/**
 * Banner motion (DESIGN.md, section 5, "Banners"): it arrives by dropping a few points into
 * place with a slight overshoot while it fades up, after a short wait, so a banner that is
 * replacing another one (in the interval sheet, say) only arrives once the old one has gone
 * and the two never overlap. Its icon lands a beat later with a bounce, and a warning icon gives
 * one nudge. Leaving, it lifts and shrinks away quickly. Whatever is below it glides into its
 * new place on a spring instead of jumping.
 */
const bannerIn = new Keyframe({
  0: { opacity: 0, transform: [{ translateY: -12 }, { scale: 0.96 }] },
  65: { opacity: 1, transform: [{ translateY: 1.5 }, { scale: 1.01 }], easing: ease.decelerate },
  100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: ease.standard },
})
  .duration(dur.slow)
  .delay(dur.fast)
  .reduceMotion(ReduceMotion.System);
const bannerOut = new Keyframe({
  0: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] },
  100: { opacity: 0, transform: [{ translateY: -8 }, { scale: 0.97 }], easing: ease.accelerate },
})
  .duration(dur.fast)
  .reduceMotion(ReduceMotion.System);
const iconIn = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.4 }, { rotate: "-20deg" }] },
  60: { opacity: 1, transform: [{ scale: 1.15 }, { rotate: "6deg" }], easing: ease.decelerate },
  100: { opacity: 1, transform: [{ scale: 1 }, { rotate: "0deg" }], easing: ease.standard },
})
  .duration(dur.slow)
  .delay(dur.fast + dur.base)
  .reduceMotion(ReduceMotion.System);
const nudge = new Keyframe({
  0: { transform: [{ rotate: "0deg" }] },
  25: { transform: [{ rotate: "-10deg" }] },
  50: { transform: [{ rotate: "8deg" }] },
  75: { transform: [{ rotate: "-4deg" }] },
  100: { transform: [{ rotate: "0deg" }] },
})
  .duration(dur.slower)
  .delay(dur.fast + dur.slow + dur.base)
  .reduceMotion(ReduceMotion.System);

/** A message inside the flow of a screen, with optional actions. */
export function Banner({ tone = "info", title, children, action, emoji, icon }: { tone?: BannerTone; title?: string; children: ReactNode; action?: ReactNode; emoji?: string; /** In place of the tone's usual icon. */ icon?: keyof typeof Feather.glyphMap }) {
  const bg = { info: c.accentSoft, warning: c.warningSoft, danger: c.dangerSoft, success: c.successSoft }[tone];
  const fg = { info: c.accent, warning: c.warning, danger: c.danger, success: c.success }[tone];
  return (
    <Animated.View
      entering={bannerIn}
      exiting={bannerOut}
      layout={LinearTransition.springify().damping(22).stiffness(240).reduceMotion(ReduceMotion.System)}
      accessibilityRole={tone === "warning" || tone === "danger" ? "alert" : "summary"}
      style={[styles.banner, { backgroundColor: bg }]}
    >
      <Animated.View entering={iconIn}>
        <Animated.View entering={tone === "warning" ? nudge : undefined}>
          {emoji ? <Text variant="lg">{emoji}</Text> : <Feather name={icon ?? BANNER_ICON[tone]} size={18} color={fg} style={styles.bannerIcon} />}
        </Animated.View>
      </Animated.View>
      <View style={styles.bannerBody}>
        {title && (
          <Text variant="md" weight="bold">
            {title}
          </Text>
        )}
        {typeof children === "string" ? (
          <Text variant="sm" tone="secondary">
            {children}
          </Text>
        ) : (
          children
        )}
        {action && <View style={styles.bannerAction}>{action}</View>}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: { backgroundColor: c.surface, borderRadius: radius.xl, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, overflow: "hidden" },
  panelPad: { padding: space[5], gap: space[4] },
  gpanel: { borderRadius: radius.xl, overflow: "hidden" },
  sectionTitle: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: space[3] },
  sectionLeft: { flexDirection: "row", alignItems: "baseline", gap: space[2], flexShrink: 1 },
  chip: { flexDirection: "row", alignItems: "center", gap: 5, paddingVertical: 5, paddingHorizontal: 10, borderRadius: radius.full, alignSelf: "flex-start" },
  chipDot: { width: 7, height: 7, borderRadius: 4 },
  word: { overflow: "hidden" },
  sticker: {
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  pairPill: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start" },
  pill: { flexDirection: "row", alignItems: "center", gap: space[2], paddingVertical: 6, paddingHorizontal: space[3], borderRadius: radius.full, alignSelf: "flex-start" },
  dotWrap: { width: 8, height: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  halo: { position: "absolute" },
  banner: { flexDirection: "row", gap: space[3], padding: space[4], borderRadius: radius.lg },
  bannerIcon: { marginTop: 2 },
  bannerBody: { flex: 1, gap: space[1] },
  bannerAction: { flexDirection: "row", gap: space[2], marginTop: space[2], flexWrap: "wrap" },
});
