// A pending request, seen by the person who sent it or by the person who got it.
import { useEffect } from "react";
import { Alert, StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import { enter } from "../../lib/motion";
import { Hero } from "../../components/motion/Hero";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { GradientText } from "../../components/ui/GradientText";
import { Chip, StatusPill } from "../../components/ui/Pieces";
import { Text } from "../../components/ui/Text";
import { Aura, Grain } from "../../components/ui/Texture";
import { intervalLabel } from "../../lib/format";
import { c, firstName, radius, space, VIBE, vibeOf } from "../../lib/theme";
import type { ConnectionView, PublicUser } from "../../lib/types";
import { PromiseCards } from "./ConnectStage";

/** A small heart bouncing back and forth between the two of you while you wait. */
function Shuttle() {
  const reduced = useReducedMotion();
  const t = useSharedValue(0.5);
  useEffect(() => {
    if (!reduced) {
      t.value = 0;
      t.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.cubic) }), -1, true);
    }
  }, [reduced, t]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: (t.value - 0.5) * 60 }, { scale: 0.8 + 0.4 * Math.sin(t.value * Math.PI) }] }));
  return (
    <View style={styles.track}>
      <View style={[styles.dash, { borderColor: c.borderStrong }]} />
      <Animated.Text style={[styles.heart, style]}>💗</Animated.Text>
    </View>
  );
}

export function RequestStage({
  me,
  connection,
  pending,
  onCancel,
  onRespond,
}: {
  me: PublicUser;
  connection: ConnectionView;
  pending: string | null;
  onCancel: () => void;
  onRespond: (accept: boolean, block?: boolean) => void;
}) {
  const p = connection.partner;
  const partner = firstName(p.name);
  const outgoing = connection.requestedByMe;
  const busy = pending !== null;
  const rise = (i: number) => enter.up(i * 1.5);
  const pv = VIBE[vibeOf(p)];
  const mv = VIBE[vibeOf(me)];
  const daysLeft = connection.expiresAt ? Math.max(1, Math.ceil((Date.parse(connection.expiresAt) - Date.now()) / 86_400_000)) : null;
  const expiry = daysLeft ? `If there's no answer, it ends by itself in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}.` : "";

  function decline() {
    Alert.alert(`Say no to ${partner}?`, `${partner} is told you declined. Block them too if you don't want another request from them; they won't be told.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Decline", onPress: () => onRespond(false) },
      { text: "Decline and block", style: "destructive", onPress: () => onRespond(false, true) },
    ]);
  }

  return (
    <View style={styles.stage}>
      <Animated.View entering={rise(0)} style={styles.hero}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: "#130F1B" }]} />
        <Aura
          blobs={[
            { x: 0.15, y: 0.25, r: 0.6, color: mv.to, opacity: 0.55 },
            { x: 0.9, y: 0.3, r: 0.6, color: pv.from, opacity: 0.5 },
          ]}
        />
        <Grain opacity={0.6} />
        <StatusPill tone="waiting" style={styles.pill}>
          {outgoing ? "waiting for a yes" : "request for you"}
        </StatusPill>
        <View style={styles.pair}>
          <Hero tag="pair-me">
            <Avatar person={me} size={92} ring="outline" />
          </Hero>
          <Shuttle />
          <Hero tag="pair-partner">
            <Avatar person={p} size={92} ring="outline" />
          </Hero>
        </View>
        {p.mood && !outgoing && <Chip emoji="💭" tone="light" style={styles.center}>{p.mood}</Chip>}
      </Animated.View>

      <Animated.View entering={rise(1)} style={styles.text}>
        {outgoing ? (
          <>
            <Text variant="2xl" weight="heavy" align="center" accessibilityRole="header">
              {`waiting on ${partner}`}
            </Text>
            <GradientText serif variant="2xl" style={styles.centerSerif}>
              to say yes
            </GradientText>
            <Text tone="secondary" align="center" style={styles.lead}>
              {`Nothing is shared yet. ${partner} sees your request the next time they open Kunect, and can say no. ${expiry}`}
            </Text>
          </>
        ) : (
          <>
            <Text variant="2xl" weight="heavy" align="center" accessibilityRole="header">
              {`${partner} wants to`}
            </Text>
            <GradientText serif style={styles.bigSerif}>
              kunect
            </GradientText>
            <Text tone="secondary" align="center" style={styles.lead}>
              {`If you say yes, you'll both see each other's location every ${intervalLabel(connection.intervalMinutes)}. Nothing is shared unless you accept. ${expiry}`}
            </Text>
          </>
        )}
      </Animated.View>

      <Animated.View entering={rise(2)} style={styles.actions}>
        {outgoing ? (
          <Button icon="x" variant="glass" size="lg" block loading={pending === "cancel"} disabled={busy} onPress={onCancel}>
            Cancel request
          </Button>
        ) : (
          <>
            <Button variant="lime" size="lg" emoji="🫶" block loading={pending === "accept"} disabled={busy} onPress={() => onRespond(true)}>
              Yes, connect us
            </Button>
            <Button variant="ghost" size="lg" icon="x" block loading={pending === "decline"} disabled={busy} onPress={decline}>
              No thanks
            </Button>
          </>
        )}
      </Animated.View>

      <PromiseCards />
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { gap: space[5] },
  hero: { borderRadius: radius.xxl, overflow: "hidden", alignItems: "center", gap: space[5], paddingVertical: space[7], borderWidth: StyleSheet.hairlineWidth, borderColor: c.borderStrong },
  pill: { alignSelf: "center" },
  center: { alignSelf: "center" },
  pair: { flexDirection: "row", alignItems: "center" },
  track: { width: 90, height: 40, alignItems: "center", justifyContent: "center" },
  dash: { position: "absolute", left: 4, right: 4, borderTopWidth: 2, borderStyle: "dashed" },
  heart: { fontSize: 22 },
  text: { alignItems: "center", paddingHorizontal: space[2] },
  centerSerif: { marginTop: -2 },
  bigSerif: { fontSize: 66, lineHeight: 72, marginTop: -8 },
  lead: { marginTop: space[3] },
  actions: { gap: space[2] },
});
