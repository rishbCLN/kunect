// "Everything okay?": when her trip looks wrong (late, heading away, stopped for long), Kunect
// asks her first, on the whole screen, before telling her partner. She has 2 minutes.
//
// Motion: the screen rises in out of a slight tilt with a warning haptic. A ring around the
// question drains in real time toward the moment her partner is told, and the countdown inside
// it rolls each second. The light behind breathes amber; in the last 30 seconds it turns red,
// the ring follows, the breathing quickens and the phone taps once, so time running out is felt
// without being read. "I'm fine" collapses the ring into a tick before the screen leaves.
// Reduce Motion: no breathing; the ring still drains (it's information, not decoration).
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  FadeOut,
  interpolate,
  interpolateColor,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";
import { Ticker } from "../../../components/motion/Numbers";
import { Button } from "../../../components/ui/Button";
import { Text } from "../../../components/ui/Text";
import { Aura, Grain } from "../../../components/ui/Texture";
import { useNow } from "../../../hooks/useNow";
import { clock } from "../../../lib/format";
import { enter, haptic } from "../../../lib/motion";
import { c, firstName, space } from "../../../lib/theme";
import type { TripView } from "../../../lib/types";

const ACircle = Animated.createAnimatedComponent(Circle);
const WINDOW_MS = 2 * 60_000;
const SIZE = 220;
const STROKE = 10;

const QUESTION: Record<NonNullable<TripView["check"]>["reason"], (to: string) => string> = {
  late: (to) => `You were due at ${to}.`,
  away: (to) => `You seem to be heading away from ${to}.`,
  stopped: (to) => `You've been stopped for a while, away from ${to}.`,
};

export function CheckOverlay({ trip, partner, busy, onFine, onHelp }: { trip: TripView; partner: string; busy: string | null; onFine: () => void; onHelp: () => void }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const now = useNow(1000);
  const check = trip.check!;
  const answerBy = new Date(check.answerBy).getTime();
  const left = Math.max(0, answerBy - now);
  const urgent = left <= 30_000;

  const fill = useSharedValue(Math.min(1, left / WINDOW_MS));
  const red = useSharedValue(urgent ? 1 : 0);
  const breathe = useSharedValue(0);
  const tapped = useRef(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    haptic.warning();
  }, [check.askedAt]);

  // The ring drains linearly to the moment her partner is told.
  useEffect(() => {
    const ms = Math.max(0, answerBy - Date.now());
    fill.value = ms / WINDOW_MS;
    fill.value = withTiming(0, { duration: ms, easing: Easing.linear });
  }, [answerBy, fill]);

  useEffect(() => {
    red.value = withTiming(urgent ? 1 : 0, { duration: 600 });
    if (urgent && !tapped.current) {
      tapped.current = true;
      haptic.warning();
    }
    if (reduced) return;
    breathe.value = withRepeat(withTiming(1, { duration: urgent ? 700 : 1800, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [urgent, reduced, red, breathe]);

  const r = (SIZE - STROKE) / 2;
  const circ = 2 * Math.PI * r;
  const ring = useAnimatedProps(() => ({
    strokeDashoffset: circ * (1 - fill.value),
    stroke: interpolateColor(red.value, [0, 1], [c.warning, c.danger]),
  }));
  const glow = useAnimatedStyle(() => ({ opacity: interpolate(breathe.value, [0, 1], [0.55, 1]) }));
  const redGlow = useAnimatedStyle(() => ({ opacity: red.value * interpolate(breathe.value, [0, 1], [0.5, 1]) }));

  const fine = () => {
    setDone(true);
    haptic.success();
    onFine();
  };

  return (
    <Animated.View entering={enter.up()} exiting={FadeOut.duration(220)} style={[StyleSheet.absoluteFill, styles.root]} accessibilityViewIsModal>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "#0D0A0C" }]} />
      <Animated.View style={[StyleSheet.absoluteFill, glow]}>
        <Aura
          blobs={[
            { x: 0.5, y: 0.36, r: 0.85, color: c.warning, opacity: 0.4 },
            { x: 0.0, y: 1.0, r: 0.6, color: "#FF8A3D", opacity: 0.3 },
          ]}
        />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, redGlow]}>
        <Aura blobs={[{ x: 0.5, y: 0.36, r: 0.95, color: c.danger, opacity: 0.55 }]} />
      </Animated.View>
      <Grain opacity={0.6} />

      <View style={[styles.center, { paddingTop: insets.top + space[8] }]}>
        <View style={styles.dial}>
          <Svg width={SIZE} height={SIZE} style={StyleSheet.absoluteFill}>
            <Circle cx={SIZE / 2} cy={SIZE / 2} r={r} stroke="rgba(255,255,255,0.1)" strokeWidth={STROKE} fill="none" />
            <ACircle
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={r}
              strokeWidth={STROKE}
              strokeLinecap="round"
              fill="none"
              strokeDasharray={`${circ} ${circ}`}
              animatedProps={ring}
              transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
            />
          </Svg>
          <Text style={styles.emoji}>{done ? "👍" : trip.emoji ?? "📍"}</Text>
          <Ticker value={clock(left)} charWidth={20} height={40} mono style={styles.count} />
          <Text variant="xs" tone="secondary" caps>
            {`then ${firstName(partner)} is told`}
          </Text>
        </View>
        <Text weight="heavy" align="center" style={styles.title} accessibilityRole="header">
          {"everything "}
          <Text serif style={styles.titleSerif}>
            okay?
          </Text>
        </Text>
        <Text tone="secondary" align="center" style={styles.lead}>
          {`${QUESTION[check.reason](trip.to)} If you don't answer, ${firstName(partner)} gets your last spot and battery.`}
        </Text>
      </View>

      <View style={[styles.bottom, { paddingBottom: insets.bottom + space[6] }]}>
        <Button variant="lime" size="lg" icon="check" block loading={busy === "trip-answer" && done} disabled={!!busy} onPress={fine}>
          {check.reason === "late" ? "I'm fine, add 15 min" : "I'm fine"}
        </Button>
        <Button variant="danger" size="lg" emoji="🆘" block disabled={!!busy} onPress={onHelp} accessibilityHint={`Tells ${firstName(partner)} now, with where you are`}>
          {`Help: tell ${firstName(partner)} now`}
        </Button>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { zIndex: 60, elevation: 60 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: space[8], gap: space[3] },
  dial: { width: SIZE, height: SIZE, alignItems: "center", justifyContent: "center", marginBottom: space[4], gap: space[1] },
  emoji: { fontSize: 40, lineHeight: 48 },
  count: { fontSize: 34, lineHeight: 40, color: c.text },
  title: { fontSize: 44, lineHeight: 46, letterSpacing: -2, color: c.text },
  titleSerif: { fontSize: 50, lineHeight: 46, color: c.text },
  lead: { maxWidth: 320 },
  bottom: { paddingHorizontal: space[6], gap: space[3] },
});
