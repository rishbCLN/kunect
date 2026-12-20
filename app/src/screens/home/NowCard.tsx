// The hero: where the two of you stand right now, in big type on your two colors,
// with the two controls that must always be one tap away: pause and disconnect.
import { useEffect } from "react";
import { Alert, Linking, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Float } from "../../components/motion/Float";
import { Button } from "../../components/ui/Button";
import { Banner, Sticker } from "../../components/ui/Pieces";
import { PressableScale } from "../../components/ui/PressableScale";
import { Text } from "../../components/ui/Text";
import { Aura, Grain } from "../../components/ui/Texture";
import type { LocationProblem } from "../../hooks/useLocationSharing";
import { intervalLabel } from "../../lib/format";
import { dur, ease, enter, flipIn } from "../../lib/motion";
import { c, firstName, radius, space, VIBE, vibeOf } from "../../lib/theme";
import type { ConnectionView, PublicUser } from "../../lib/types";
import { Feather } from "@expo/vector-icons";

export function NowCard({
  me,
  connection,
  problem,
  onRetryLocation,
  pending,
  onPause,
  onDisconnect,
  onSharing,
  background,
}: {
  me: PublicUser;
  connection: ConnectionView;
  problem: LocationProblem;
  onRetryLocation: () => void;
  pending: string | null;
  onPause: (paused: boolean) => void;
  onDisconnect: () => void;
  /** Opens "What you share". */
  onSharing: () => void;
  /** True while this phone also shares with the app closed. */
  background?: boolean;
}) {
  const p = connection.partner;
  const partner = firstName(p.name);
  const paused = connection.paused;
  // Only the person who paused can resume, so a pause can't be overridden.
  const canResume = !paused || paused.byMe;
  const busy = pending !== null;
  const mv = VIBE[vibeOf(me)];
  const pv = VIBE[vibeOf(p)];
  const pausedV = useSharedValue(paused ? 1 : 0);
  useEffect(() => {
    pausedV.value = withTiming(paused ? 1 : 0, { duration: dur.slower + 200, easing: ease.standard });
  }, [paused, pausedV]);
  const liveLayer = useAnimatedStyle(() => ({ opacity: 1 - pausedV.value }));
  const pausedLayer = useAnimatedStyle(() => ({ opacity: pausedV.value }));

  function confirmDisconnect() {
    Alert.alert(
      `Disconnect from ${p.name}?`,
      `Sharing stops right away for both of you, and every location either of you shared is deleted. ${p.name} gets an alert, and to connect again you both have to set it up again.`,
      [
        { text: "Keep connection", style: "cancel" },
        { text: "Disconnect", style: "destructive", onPress: onDisconnect },
      ],
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.card}>
        {/* Live and paused each have their own light; switching cross-fades between them
            slowly, like a room's lights changing, instead of snapping. */}
        <Animated.View style={[StyleSheet.absoluteFill, liveLayer]}>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: "#140F1E" }]} />
          <Aura
            blobs={[
              { x: 0.05, y: 0.05, r: 0.75, color: mv.to, opacity: 0.75 },
              { x: 1, y: 0.35, r: 0.65, color: pv.from, opacity: 0.6 },
              { x: 0.4, y: 1.05, r: 0.6, color: BRAND_VIOLET, opacity: 0.45 },
            ]}
          />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, pausedLayer]}>
          <View style={[StyleSheet.absoluteFill, { backgroundColor: "#1C1710" }]} />
          <Aura
            blobs={[
              { x: 0.1, y: 0.1, r: 0.7, color: c.warning, opacity: 0.35 },
              { x: 0.95, y: 0.9, r: 0.6, color: "#FF7A45", opacity: 0.25 },
            ]}
          />
        </Animated.View>
        <Grain opacity={0.7} />

        <Float seed={2} style={styles.sticker} amount={3} sway={5}>
          {/* The sticker flips over to its other side when the state changes. */}
          <Animated.View key={paused ? "p" : "l"} entering={flipIn}>
            <Sticker emoji={paused ? "⏸️" : "🫶"} size={48} tilt={12} />
          </Animated.View>
        </Float>

        <Animated.View key={paused ? "p" : "l"} entering={enter.up()} style={styles.text}>
          <Text variant="md" weight="semibold" style={styles.kicker}>
            {paused ? "sharing is" : `you & ${partner} are`}
          </Text>
          <Text serif style={styles.huge}>
            {paused ? "paused" : "live"}
          </Text>
          <Text variant="sm" weight="medium" style={styles.lead}>
            {paused
              ? paused.byMe
                ? "You paused it, so neither of you shares a location. Only you can turn it back on."
                : `${paused.byName} paused it, so neither of you shares a location. Only ${firstName(paused.byName)} can turn it back on.`
              : `Both of you said yes. You share every ${intervalLabel(connection.intervalMinutes)}${background ? ", even with Kunect closed" : " while Kunect is open"}, never live.`}
          </Text>
        </Animated.View>

        <ShareStrip connection={connection} paused={!!paused} background={!!background} onPress={onSharing} />

        <View style={styles.actions}>
          {paused ? (
            <Button
              variant={canResume ? "lime" : "glass"}
              emoji={canResume ? "▶️" : "⏳"}
              style={styles.grow}
              loading={pending === "resume"}
              disabled={busy || !canResume}
              onPress={() => onPause(false)}
            >
              {canResume ? "Resume" : `Waiting for ${firstName(paused.byName)}`}
            </Button>
          ) : (
            <Button variant="light" icon="pause" style={styles.grow} loading={pending === "pause"} disabled={busy} onPress={() => onPause(true)} accessibilityHint="Stops sharing for both of you">
              Pause for both
            </Button>
          )}
          <Button variant="glass" style={styles.compact} loading={pending === "disconnect"} disabled={busy} onPress={confirmDisconnect} accessibilityHint="Ends the connection for both of you">
            Disconnect
          </Button>
        </View>
      </View>

      {problem && !paused && (
        <Animated.View entering={enter.down()}>
          <Banner
            tone="warning"
            emoji="📡"
            title="Your location isn't being shared"
            action={
              problem.canAsk ? (
                <Button size="sm" variant="lime" icon="map-pin" onPress={onRetryLocation}>
                  Allow location
                </Button>
              ) : (
                <Button size="sm" variant="glass" icon="settings" onPress={() => Linking.openSettings()}>
                  Open settings
                </Button>
              )
            }
          >
            {problem.message}
          </Banner>
        </Animated.View>
      )}
    </View>
  );
}

const BRAND_VIOLET = "#7B5CFF";

/**
 * The "sharing is on" line: what leaves your phone right now, always in view on the main card,
 * one tap from the switches. Required in spirit by both stores: sharing is never invisible.
 */
function ShareStrip({ connection, paused, background, onPress }: { connection: ConnectionView; paused: boolean; background: boolean; onPress: () => void }) {
  const mine = connection.sharing.mine;
  const items = [
    { on: true, emoji: "📍", word: "location" },
    { on: background, emoji: "🌙", word: "when closed" },
    { on: mine.battery, emoji: "🔋", word: "battery" },
    { on: mine.motion, emoji: "🚶", word: "movement" },
  ].filter((x) => x.on);
  const words = items.map((x) => x.word).join(", ");
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={paused ? "Sharing is paused. See what you share." : `You share: ${words}. Change what you share.`} onPress={onPress} style={styles.strip}>
      <View style={styles.stripDots}>
        <View style={[styles.liveDot, { backgroundColor: paused ? c.warning : c.lime }]} />
        <Text variant="xs" weight="bold" style={styles.stripKicker}>
          {paused ? "NOTHING LEAVES YOUR PHONE" : "YOU SHARE"}
        </Text>
      </View>
      <Text variant="sm" weight="semibold" numberOfLines={1} style={styles.stripText}>
        {paused ? "paused" : items.map((x) => x.emoji).join(" ") + "  " + words}
      </Text>
      <Feather name="chevron-right" size={18} color="rgba(255,255,255,0.8)" />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[3] },
  card: { borderRadius: radius.xxl, overflow: "hidden", padding: space[5], paddingTop: space[7], gap: space[6], borderWidth: StyleSheet.hairlineWidth, borderColor: c.borderStrong },
  sticker: { position: "absolute", top: space[5], right: space[5] },
  text: { gap: 0, paddingRight: space[10] },
  kicker: { color: "rgba(255,255,255,0.86)" },
  huge: { fontSize: 86, lineHeight: 88, letterSpacing: -2, color: "#fff", marginTop: -4, marginLeft: -4 },
  lead: { color: "rgba(255,255,255,0.78)", marginTop: space[2] },
  actions: { flexDirection: "row", gap: space[2] },
  strip: { flexDirection: "row", alignItems: "center", gap: space[2], marginTop: -space[2], paddingVertical: space[2], paddingHorizontal: space[3], borderRadius: radius.full, backgroundColor: "rgba(0,0,0,0.28)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.18)" },
  stripDots: { flexDirection: "row", alignItems: "center", gap: 6 },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  stripKicker: { color: "rgba(255,255,255,0.7)", letterSpacing: 0.8 },
  stripText: { flex: 1, color: "#fff" },
  grow: { flexGrow: 1, paddingHorizontal: space[4] },
  compact: { paddingHorizontal: space[4] },
});
