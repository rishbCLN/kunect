// "Your person": the two of you as one pill, your partner and their status line, and the
// numbers that matter right now, in a row of bubbles you can swipe through.
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { enter } from "../../lib/motion";
import { Hero } from "../../components/motion/Hero";
import { Avatar } from "../../components/ui/Avatar";
import { Chip, PairPill, Panel } from "../../components/ui/Pieces";
import { PressableScale } from "../../components/ui/PressableScale";
import { ProgressRing } from "../../components/ui/ProgressRing";
import { Text } from "../../components/ui/Text";
import { useNow } from "../../hooks/useNow";
import { distanceMeters, formatDistance, intervalLabel, timeAgo } from "../../lib/format";
import { c, firstName, space, VIBE, vibeOf } from "../../lib/theme";
import { batteryEmoji, hereFor, MOTION } from "../../lib/signals";
import type { ConnectionView, PlaceView, PublicUser, SharedLocation, Signals, TogetherState } from "../../lib/types";

const BUBBLE = 76;
const BRAND_PINK = "#FF3D8B";

function togetherFor(ms: number): string {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 >= 10 ? ` ${m % 60} min` : ""}`;
}

function Item({ i, top, line1, line2, tone, onPress, label }: { i: number; top: ReactNode; line1: string; line2: string; tone?: "lime" | "warning" | "muted" | "brand"; onPress?: () => void; label: string }) {
  const color = tone === "lime" ? c.lime : tone === "warning" ? c.warning : tone === "brand" ? c.brand : c.text3;
  const body = (
    <>
      <View style={styles.top}>{top}</View>
      <Text variant="sm" weight="semibold" align="center" numberOfLines={1}>
        {line1}
      </Text>
      <Text variant="xs" weight="medium" align="center" numberOfLines={2} style={{ color }}>
        {line2}
      </Text>
    </>
  );
  return (
    <Animated.View entering={enter.right(i, 60)}>
      {onPress ? (
        <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.item}>
          {body}
        </PressableScale>
      ) : (
        <View style={styles.item} accessible accessibilityLabel={label}>
          {body}
        </View>
      )}
    </Animated.View>
  );
}

function Bubble({ children, colors }: { children: ReactNode; colors?: readonly [string, string] }) {
  return (
    <View style={[styles.bubble, !colors && { backgroundColor: c.surface3 }]}>
      {colors && <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.round]} />}
      {children}
    </View>
  );
}

export function PersonPanel({
  me,
  connection,
  myLatest,
  partnerLatest,
  nextShareAt,
  serverOffset,
  locating,
  hasProblem,
  onInterval,
  onProfile,
  partnerSignals,
  places,
  together,
}: {
  partnerSignals: Signals | null;
  places: PlaceView[];
  together: TogetherState | null;
  me: PublicUser;
  connection: ConnectionView;
  myLatest: SharedLocation | null;
  partnerLatest: SharedLocation | null;
  nextShareAt: string | null;
  serverOffset: number;
  locating: boolean;
  hasProblem: boolean;
  onInterval: () => void;
  onProfile: () => void;
}) {
  const now = useNow(1000) + serverOffset;
  const p = connection.partner;
  const pv = VIBE[vibeOf(p)];
  const paused = connection.paused;
  const days = connection.activatedAt ? Math.max(1, Math.ceil((now - new Date(connection.activatedAt).getTime()) / 86_400_000)) : 1;
  const total = connection.intervalMinutes * 60_000;
  const remaining = nextShareAt ? Math.max(0, new Date(nextShareAt).getTime() - now) : 0;
  const mins = Math.ceil(remaining / 60_000);
  const still = !!paused || (hasProblem && !locating);
  const partnerAt = places.find((x) => x.hereSince.partner) ?? null;
  const distance = myLatest && partnerLatest ? formatDistance(distanceMeters(myLatest, partnerLatest)) : null;

  let ringText: string;
  let ringLine: string;
  if (paused) {
    ringText = "⏸";
    ringLine = "paused";
  } else if (hasProblem && !locating) {
    ringText = "!";
    ringLine = "not sharing";
  } else if (locating || remaining === 0) {
    ringText = "…";
    ringLine = "sharing now";
  } else {
    ringText = remaining < 60_000 ? `${Math.ceil(remaining / 1000)}s` : `${mins}m`;
    ringLine = remaining < 60_000 ? "in a moment" : `in ${mins} min`;
  }

  return (
    <Panel padded={false} style={styles.panel}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text variant="lg" weight="bold" accessibilityRole="header">
            Your person
          </Text>
          <Text variant="lg" weight="bold" tone="muted">
            You
          </Text>
        </View>
        <Chip emoji="🔥" tone="glass">{`${days} ${days === 1 ? "day" : "days"}`}</Chip>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        <Item
          i={0}
          top={
            <Hero tag="pair-me">
              <PairPill a={me} b={p} size={BUBBLE - 12} dim={!!paused} />
            </Hero>
          }
          line1={`you & ${firstName(p.name)}`}
          line2={paused ? "are paused" : "are sharing"}
          tone={paused ? "warning" : "lime"}
          label={paused ? `You and ${p.name}: sharing is paused` : `You and ${p.name} are sharing`}
        />
        <Item
          i={1}
          top={
            <Hero tag="pair-partner">
              <Avatar person={p} size={BUBBLE} ring={paused ? "paused" : "live"} />
            </Hero>
          }
          line1={firstName(p.name)}
          line2={p.mood ? `“${p.mood}”` : paused ? "hidden while paused" : partnerLatest ? `shared ${timeAgo(partnerLatest.createdAt, now)}` : "no share yet"}
          tone={p.mood ? "brand" : "muted"}
          label={`${p.name}${p.mood ? `, status: ${p.mood}` : ""}`}
        />
        {together && (together.since || together.weekMinutes > 0) && (
          <Item
            i={2}
            top={
              <Bubble colors={[BRAND_PINK, "#9B6BFF"]}>
                <Text style={styles.motion}>{together.since ? "💞" : "🫶"}</Text>
              </Bubble>
            }
            line1={together.since ? "together" : "this week"}
            line2={together.since ? `for ${togetherFor(now - new Date(together.since).getTime())}` : `${togetherFor(together.weekMinutes * 60_000)} together`}
            tone={together.since ? "brand" : "muted"}
            label={together.since ? `You're together now` : `${togetherFor(together.weekMinutes * 60_000)} together this week`}
          />
        )}
        {partnerAt && (
          <Item
            i={2}
            top={
              <Bubble colors={[c.lime, "#2BD67B"]}>
                <Text style={styles.motion}>{partnerAt.emoji ?? "📍"}</Text>
              </Bubble>
            }
            line1={`at ${partnerAt.name}`}
            line2={hereFor(partnerAt.hereSince.partner, now) ?? "now"}
            tone="lime"
            label={`${p.name} is at ${partnerAt.name}`}
          />
        )}
        {partnerSignals?.battery && (
          <Item
            i={2}
            top={
              <ProgressRing
                size={BUBBLE}
                stroke={6}
                value={partnerSignals.battery.pct / 100}
                color={partnerSignals.battery.pct <= 15 && !partnerSignals.battery.charging ? c.danger : c.lime}
                color2={partnerSignals.battery.pct <= 15 && !partnerSignals.battery.charging ? c.warning : "#2BD67B"}
                label={`${p.name}'s battery`}
              >
                <Text variant="md" weight="heavy">{`${partnerSignals.battery.pct}%`}</Text>
              </ProgressRing>
            }
            line1={`${batteryEmoji(partnerSignals.battery)} battery`}
            line2={partnerSignals.battery.charging ? "charging" : timeAgo(partnerSignals.battery.at, now)}
            tone={partnerSignals.battery.pct <= 15 && !partnerSignals.battery.charging ? "warning" : "muted"}
            label={`${p.name}'s battery: ${partnerSignals.battery.pct}%${partnerSignals.battery.charging ? ", charging" : ""}`}
          />
        )}
        {partnerSignals?.motion && (
          <Item
            i={3}
            top={
              <Bubble colors={[pv.from, pv.to]}>
                <Text style={styles.motion}>{MOTION[partnerSignals.motion.kind].emoji}</Text>
              </Bubble>
            }
            line1={MOTION[partnerSignals.motion.kind].label}
            line2={hereFor(partnerSignals.motion.hereSince, now) ?? timeAgo(partnerSignals.motion.at, now)}
            label={`${p.name} is ${MOTION[partnerSignals.motion.kind].label}`}
          />
        )}
        <Item
          i={4}
          top={
            <ProgressRing
              key={`${nextShareAt}-${still}`}
              size={BUBBLE}
              stroke={6}
              value={still ? 0 : remaining / total}
              durationMs={still ? 0 : remaining}
              muted={still}
              color={c.lime}
              color2="#2BD67B"
              label={`Next share ${ringLine}`}
            >
              <Text variant="lg" weight="heavy">
                {ringText}
              </Text>
            </ProgressRing>
          }
          line1="next share"
          line2={ringLine}
          tone={still ? "warning" : "muted"}
          label={`Your next share: ${ringLine}`}
        />
        <Item
          i={5}
          top={
            <Bubble colors={[pv.from, pv.to]}>
              <Text weight="heavy" style={[styles.big, { color: pv.ink }]}>
                {connection.intervalMinutes === 60 ? "1" : String(connection.intervalMinutes)}
              </Text>
              <Text variant="xs" weight="bold" style={{ color: pv.ink, marginTop: -4 }}>
                {connection.intervalMinutes === 60 ? "hour" : "min"}
              </Text>
            </Bubble>
          }
          line1="every"
          line2={connection.intervalProposal ? "change suggested" : intervalLabel(connection.intervalMinutes)}
          tone={connection.intervalProposal ? "brand" : "muted"}
          onPress={onInterval}
          label={`You share every ${intervalLabel(connection.intervalMinutes)}. Tap to suggest a change.`}
        />
        <Item
          i={6}
          top={
            <Bubble>
              <Text variant="lg">📍</Text>
              <Text variant="xs" weight="bold" numberOfLines={1}>
                {distance ?? "—"}
              </Text>
            </Bubble>
          }
          line1="apart"
          line2={distance ? "at last share" : "after both share"}
          label={distance ? `${distance} apart at the last share` : "Distance shows after you both share"}
        />
        <Item
          i={7}
          top={
            <Bubble colors={[c.accent, c.brand]}>
              <Text weight="heavy" style={[styles.big, { color: "#fff" }]}>
                {String(connection.shares.mine + connection.shares.partner)}
              </Text>
            </Bubble>
          }
          line1="check-ins"
          line2="see profile"
          onPress={onProfile}
          label={`${connection.shares.mine + connection.shares.partner} check-ins so far. Opens your profile.`}
        />
      </ScrollView>
    </Panel>
  );
}

const styles = StyleSheet.create({
  panel: { paddingTop: space[5], paddingBottom: space[4] },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space[5] },
  headerLeft: { flexDirection: "row", alignItems: "baseline", gap: space[3] },
  row: { paddingHorizontal: space[4], paddingTop: space[4], gap: space[1] },
  item: { minWidth: BUBBLE + 20, maxWidth: 150, alignItems: "center", paddingHorizontal: space[1], gap: 2 },
  top: { height: BUBBLE + 4, justifyContent: "center", alignItems: "center", marginBottom: space[2] },
  bubble: { width: BUBBLE, height: BUBBLE, borderRadius: BUBBLE / 2, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  round: { borderRadius: BUBBLE / 2 },
  motion: { fontSize: 34, lineHeight: 40 },
  big: { fontSize: 28, lineHeight: 32, letterSpacing: -1.2 },
});
