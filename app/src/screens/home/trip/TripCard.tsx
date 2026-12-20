// A trip that's on, drawn as the journey itself: a line from where she set off to where she's
// going, with her avatar riding it at how much of the way is done.
//
// Motion, all on the UI thread:
// - Her avatar glides to its new place on a spring each time a share arrives, and the part of the
//   line behind her fills in her colours as she goes.
// - The line ahead of her is dashed and the dashes march toward the destination, so the card
//   reads as "moving" at a glance. They stop the moment her phone goes quiet, and her avatar
//   fades, so a silent phone looks silent.
// - While live, a ring breathes out from her avatar; she bobs as she walks, or rocks slightly
//   in a cab or auto.
// - The card's light follows the trip's state: her colours when on track, amber when late or
//   being checked on, a slow red heartbeat once her partner has been told.
// - The status pill blends colours and rolls its word on each change; the numbers roll too.
// Reduce Motion: the avatar jumps, dashes and rings stay still, the light doesn't breathe.
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import Svg, { Line } from "react-native-svg";
import { RollingText } from "../../../components/motion/RollingText";
import { Avatar } from "../../../components/ui/Avatar";
import { Button } from "../../../components/ui/Button";
import { StatusPill, Sticker, type PillTone } from "../../../components/ui/Pieces";
import { Text } from "../../../components/ui/Text";
import { Aura, Grain } from "../../../components/ui/Texture";
import { formatDistance, timeAgo } from "../../../lib/format";
import { springs } from "../../../lib/motion";
import { c, firstName, FONT, radius, space, VIBE, vibeOf } from "../../../lib/theme";
import type { Persona, TripView } from "../../../lib/types";
import { MODE_LOOK } from "./ModeSwitch";

const ALine = Animated.createAnimatedComponent(Line);

export type TripState = "on_track" | "late" | "checking" | "told" | "quiet";

export function tripState(t: TripView, now: number): TripState {
  if (t.quiet) return "quiet";
  if (t.alert) return "told";
  if (t.check) return "checking";
  if (now > new Date(t.dueAt).getTime()) return "late";
  return "on_track";
}

const TONE: Record<TripState, PillTone> = { on_track: "live", late: "paused", checking: "paused", told: "danger", quiet: "danger" };

function stateWord(s: TripState, t: TripView, mine: boolean, partner: string): string {
  if (s === "on_track") return "on track";
  if (s === "late") return "running late";
  if (s === "checking") return "checking on you";
  if (s === "quiet") return "phone went quiet";
  if (mine) return t.alert?.reason === "help" ? `${partner} knows you need help` : `${partner} was told`;
  return t.alert?.reason === "help" ? "asked for help" : "needs a check";
}

/** A small copy of the plate, for the card's corner. */
function MiniPlate({ plate }: { plate: string }) {
  return (
    <View style={styles.miniPlate}>
      <View style={styles.miniInd} />
      <Text style={styles.miniText}>{plate}</Text>
    </View>
  );
}

function Journey({ person, progress, live, mode, emoji, color }: { person: Persona; progress: number; live: boolean; mode: TripView["mode"]; emoji: string; color: { from: string; to: string } }) {
  const reduced = useReducedMotion();
  const [w, setW] = useState(0);
  const p = useSharedValue(progress);
  const march = useSharedValue(0);
  const breathe = useSharedValue(0);
  const sway = useSharedValue(0);

  useEffect(() => {
    p.value = reduced ? progress : withSpring(progress, springs.hero);
  }, [progress, reduced, p]);

  useEffect(() => {
    if (reduced || !live) {
      march.value = 0;
      breathe.value = 0;
      sway.value = withTiming(0, { duration: 200 });
      return;
    }
    march.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.linear }), -1, false);
    breathe.value = withRepeat(withTiming(1, { duration: 2200, easing: Easing.out(Easing.quad) }), -1, false);
    sway.value =
      mode === "walk"
        ? withRepeat(withSequence(withTiming(1, { duration: 320 }), withTiming(0, { duration: 320 })), -1, false)
        : withRepeat(withSequence(withTiming(1, { duration: 140 }), withTiming(-1, { duration: 180 }), withTiming(0, { duration: 140 }), withTiming(0, { duration: 900 })), -1, false);
  }, [live, reduced, mode, march, breathe, sway]);

  const PAD = 22;
  const span = Math.max(0, w - PAD * 2 - 30);
  const rider = useAnimatedStyle(() => ({
    opacity: live ? 1 : 0.45,
    transform: [
      { translateX: PAD + p.value * span - 19 },
      { translateY: mode === "walk" ? -Math.abs(sway.value) * 3 : 0 },
      { rotate: `${mode === "walk" ? 0 : sway.value * 2.5}deg` },
    ],
  }));
  const ring = useAnimatedStyle(() => ({ opacity: 0.5 * (1 - breathe.value), transform: [{ scale: 1 + breathe.value * 0.9 }] }));
  const filled = useAnimatedStyle(() => ({ width: p.value * span }));
  const dashes = useAnimatedProps(() => ({ strokeDashoffset: -march.value * 14 }));

  return (
    <View style={styles.journey} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w > 0 && (
        <>
          <Svg style={StyleSheet.absoluteFill} width={w} height={56}>
            <ALine x1={PAD} y1={28} x2={w - PAD - 10} y2={28} stroke={c.text3} strokeWidth={3} strokeLinecap="round" strokeDasharray="2 12" animatedProps={dashes} />
          </Svg>
          <View style={[styles.origin, { left: PAD - 5, backgroundColor: color.from }]} />
          <Animated.View style={[styles.filled, { left: PAD }, filled]}>
            <LinearGradient colors={[color.from, color.to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
          </Animated.View>
          <View style={[styles.dest, { right: PAD - 14 }]}>
            <Sticker emoji={emoji} size={34} tilt={8} />
          </View>
          <Animated.View style={[styles.rider, rider]}>
            <Animated.View style={[styles.ring, { borderColor: color.to }, ring]} />
            <View style={styles.riderBorder}>
              <Avatar person={person} size={32} />
            </View>
            {mode && (
              <View style={styles.modeBadge}>
                <Text style={styles.modeEmoji}>{MODE_LOOK[mode].emoji}</Text>
              </View>
            )}
          </Animated.View>
        </>
      )}
    </View>
  );
}

export function TripCard({
  trip,
  traveller,
  mine,
  partnerName,
  now,
  pending,
  onExtend,
  onEnd,
  onFine,
  onDirections,
}: {
  trip: TripView;
  traveller: Persona;
  mine: boolean;
  /** The other person's name: who watches your trip, or who is travelling. */
  partnerName: string;
  now: number;
  pending?: string | null;
  onExtend?: (m: number) => void;
  onEnd?: () => void;
  onFine?: () => void;
  onDirections?: () => void;
}) {
  const reduced = useReducedMotion();
  const s = tripState(trip, now);
  const v = VIBE[vibeOf(traveller)];
  const left = new Date(trip.dueAt).getTime() - now;
  const progress =
    trip.startDistance && trip.distance != null ? Math.min(1, Math.max(0.04, 1 - trip.distance / Math.max(trip.startDistance, trip.distance, 1))) : 0.04;
  const alarm = s === "told" || s === "quiet";
  const warn = s === "late" || s === "checking";

  // A slow red heartbeat behind the card once someone has been told.
  const beat = useSharedValue(0);
  useEffect(() => {
    if (!alarm || reduced) {
      beat.value = withTiming(0, { duration: 300 });
      return;
    }
    beat.value = withRepeat(withSequence(withTiming(1, { duration: 260 }), withTiming(0.35, { duration: 220 }), withTiming(0.8, { duration: 220 }), withTiming(0, { duration: 900 })), -1, false);
  }, [alarm, reduced, beat]);
  const heart = useAnimatedStyle(() => ({ opacity: interpolate(beat.value, [0, 1], [0.25, 0.7]) }));

  const who = firstName(traveller.name);
  const mins = Math.max(1, Math.round(Math.abs(left) / 60_000));
  return (
    <View style={styles.card} accessibilityLabel={mine ? `Your trip to ${trip.to}` : `${who}'s trip to ${trip.to}`}>
      <Aura
        blobs={
          warn
            ? [
                { x: 0.1, y: 0, r: 0.8, color: c.warning, opacity: 0.32 },
                { x: 1, y: 1, r: 0.6, color: "#FF8A3D", opacity: 0.22 },
              ]
            : [
                { x: 0.1, y: 0, r: 0.8, color: v.from, opacity: alarm ? 0.1 : 0.3 },
                { x: 1, y: 1, r: 0.6, color: v.to, opacity: alarm ? 0.08 : 0.26 },
              ]
        }
      />
      {alarm && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, heart]}>
          <Aura blobs={[{ x: 0.5, y: 0.2, r: 1, color: c.danger, opacity: 0.45 }]} />
        </Animated.View>
      )}
      <Grain opacity={0.55} />

      <View style={styles.top}>
        <StatusPill tone={TONE[s]}>{stateWord(s, trip, mine, firstName(partnerName))}</StatusPill>
        {trip.plate ? <MiniPlate plate={trip.plate} /> : trip.mode ? <Text style={styles.cornerEmoji}>{MODE_LOOK[trip.mode].emoji}</Text> : null}
      </View>

      <Text weight="heavy" style={styles.title}>
        {mine ? "to " : `${who.toLowerCase()} → `}
        <Text serif style={styles.titleSerif}>
          {trip.to.toLowerCase()}
        </Text>
      </Text>

      <Journey person={traveller} progress={progress} live={!trip.quiet} mode={trip.mode} emoji={trip.emoji ?? "📍"} color={v} />

      <View style={styles.stats}>
        <View style={styles.stat}>
          <RollingText variant="lg" weight="heavy" style={left < 0 ? { color: c.warning } : undefined}>
            {left >= 0 ? `${mins} min` : `+${mins} min`}
          </RollingText>
          <Text variant="xs" tone="muted">
            {left >= 0 ? "left" : "late"}
          </Text>
        </View>
        <View style={styles.stat}>
          <RollingText variant="lg" weight="heavy">
            {trip.distance != null ? formatDistance(trip.distance) : "–"}
          </RollingText>
          <Text variant="xs" tone="muted">
            to go
          </Text>
        </View>
        <View style={styles.stat}>
          <RollingText variant="lg" weight="heavy" style={trip.battery != null && trip.battery <= 15 ? { color: c.danger } : undefined}>
            {trip.battery != null ? `${trip.battery}%` : "–"}
          </RollingText>
          <Text variant="xs" tone="muted">
            battery
          </Text>
        </View>
      </View>

      <Text variant="xs" tone="secondary" style={styles.line}>
        {s === "quiet"
          ? mine
            ? `Kunect lost your location for a while, so ${firstName(partnerName)} was told. It's back now if this updates.`
            : `No update from ${who}'s phone ${trip.lastShareAt ? `since it shared ${timeAgo(trip.lastShareAt, now)}` : "since the trip started"}. Try calling them.`
          : s === "told"
            ? mine
              ? `${firstName(partnerName)} got your last spot. Tap I'm fine if you're okay.`
              : `${who} didn't answer Kunect's check.${trip.lastShareAt ? ` Their last spot was shared ${timeAgo(trip.lastShareAt, now)}.` : ""} Call them.`
            : mine
              ? `${firstName(partnerName)} sees this live. You share your spot and battery every minute.`
              : `You'll be told when ${who} arrives, or if anything looks wrong.`}
      </Text>

      {mine ? (
        <View style={styles.actions}>
          {s === "told" && onFine ? (
            <Button variant="lime" size="sm" icon="check" style={styles.flex} loading={pending === "trip-answer"} disabled={!!pending} onPress={onFine}>
              {"I'm fine"}
            </Button>
          ) : (
            <Button variant="glass" size="sm" style={styles.flex} loading={pending === "trip"} disabled={!!pending} onPress={() => onExtend?.(15)}>
              +15 min
            </Button>
          )}
          <Button variant="danger" size="sm" icon="lock" style={styles.flex} loading={pending === "trip-end"} disabled={!!pending} onPress={onEnd}>
            End trip
          </Button>
        </View>
      ) : (
        (alarm || s === "late") &&
        onDirections && (
          <View style={styles.actions}>
            <Button variant="light" size="sm" icon="navigation" style={styles.flex} onPress={onDirections}>
              Directions to last spot
            </Button>
          </View>
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { borderRadius: radius.xxl, overflow: "hidden", backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.borderStrong, padding: space[5], gap: space[3] },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cornerEmoji: { fontSize: 22, lineHeight: 26 },
  title: { fontSize: 34, lineHeight: 38, letterSpacing: -1.1, color: c.text },
  titleSerif: { fontSize: 38, lineHeight: 38, color: c.text },
  journey: { height: 56, justifyContent: "center" },
  origin: { position: "absolute", top: 23, width: 10, height: 10, borderRadius: 5 },
  filled: { position: "absolute", top: 26.5, height: 3, borderRadius: 2, overflow: "hidden" },
  dest: { position: "absolute", top: 8 },
  rider: { position: "absolute", left: 0, top: 8, width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  riderBorder: { borderRadius: 19, borderWidth: 3, borderColor: "#FFFFFF", backgroundColor: "#FFFFFF" },
  ring: { position: "absolute", width: 38, height: 38, borderRadius: 19, borderWidth: 2 },
  modeBadge: { position: "absolute", right: -8, bottom: -6, width: 22, height: 22, borderRadius: 11, backgroundColor: c.surface3, alignItems: "center", justifyContent: "center", borderWidth: 1.5, borderColor: c.bg },
  modeEmoji: { fontSize: 12, lineHeight: 15 },
  stats: { flexDirection: "row", gap: space[2] },
  stat: { flex: 1, backgroundColor: c.glass, borderRadius: radius.md, paddingVertical: space[2], paddingHorizontal: space[3] },
  line: { lineHeight: 17 },
  actions: { flexDirection: "row", gap: space[2] },
  miniPlate: { flexDirection: "row", alignItems: "center", backgroundColor: "#F7F6F2", borderRadius: 4, borderWidth: 1.5, borderColor: "#111014", overflow: "hidden", height: 24 },
  miniInd: { width: 8, alignSelf: "stretch", backgroundColor: "#1F4FB8" },
  miniText: { fontFamily: FONT.mono, fontSize: 11, color: "#111014", paddingHorizontal: 6, letterSpacing: 0.5 },
});
