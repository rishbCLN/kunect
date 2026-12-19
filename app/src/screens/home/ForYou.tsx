// "For you two": big swipeable cards, each one a different thing worth a glance:
// the next check-in, how often you share, the promises behind it, and your story so far.
import { Feather } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";
import { CountUp, Ticker } from "../../components/motion/Numbers";
import { GradientPanel, SectionTitle } from "../../components/ui/Pieces";
import { PressableScale } from "../../components/ui/PressableScale";
import { Text } from "../../components/ui/Text";
import { useNow } from "../../hooks/useNow";
import { clock, intervalLabel, timeAgo } from "../../lib/format";
import { enter } from "../../lib/motion";
import { firstName, radius, space, VIBE, vibeOf } from "../../lib/theme";
import type { ConnectionView, PublicUser, SharedLocation } from "../../lib/types";

const W = 196;
const H = 228;

const STEP = W + space[3];

function Card({ i, colors, onPress, label, children, ink = "#fff", scrollX }: { i: number; colors: readonly [string, string, ...string[]]; onPress?: () => void; label: string; children: ReactNode; ink?: string; scrollX: SharedValue<number> }) {
  // As the row scrolls, the card at the front sits full size and flat; cards further along
  // shrink a little and lean back, so the row reads as a deck you flip through.
  const deck = useAnimatedStyle(() => {
    const d = (scrollX.value - i * STEP) / STEP; // 0 = front, positive = already passed, negative = coming
    return {
      opacity: interpolate(d, [-3, -1, 0, 1], [0.7, 0.92, 1, 0.6], Extrapolation.CLAMP),
      transform: [
        { scale: interpolate(d, [-2, 0, 1], [0.9, 1, 0.92], Extrapolation.CLAMP) },
        { rotate: `${interpolate(d, [-2, 0, 1], [3, 0, -4], Extrapolation.CLAMP)}deg` },
        { translateY: interpolate(d, [-2, 0], [10, 0], Extrapolation.CLAMP) },
      ],
    };
  });
  const inner = (
    <GradientPanel colors={colors} style={styles.card}>
      <View style={styles.cardBody}>{children}</View>
      {onPress && (
        <View style={[styles.go, { backgroundColor: ink === "#fff" ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.12)" }]}>
          <Feather name="arrow-up-right" size={16} color={ink} />
        </View>
      )}
    </GradientPanel>
  );
  return (
    <Animated.View entering={enter.right(i, 100)}>
      <Animated.View style={deck}>
      {onPress ? (
        <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} tilt={i % 2 ? 1.5 : -1.5}>
          {inner}
        </PressableScale>
      ) : (
        <View accessible accessibilityLabel={label}>
          {inner}
        </View>
      )}
      </Animated.View>
    </Animated.View>
  );
}

export function ForYou({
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
}: {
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
  const mv = VIBE[vibeOf(me)];
  const paused = !!connection.paused;
  const remaining = nextShareAt ? Math.max(0, new Date(nextShareAt).getTime() - now) : 0;
  const countdown = paused ? "paused" : hasProblem && !locating ? "off" : locating || remaining === 0 ? "now" : clock(remaining);
  const total = connection.shares.mine + connection.shares.partner;
  const scrollX = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollX.value = e.contentOffset.x;
  });

  return (
    <View style={styles.section}>
      <View style={styles.pad}>
        <SectionTitle title="For you two" aside="swipe →" />
      </View>
      <Animated.ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        decelerationRate="fast"
        snapToInterval={STEP}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        <Card scrollX={scrollX} i={0} colors={["#C8FF4D", "#2BD67B"]} ink="#0E1A04" label={`Next check-in ${countdown}`}>
          <Text variant="sm" weight="bold" style={styles.darkInk}>
            next check-in
          </Text>
          {/^[0-9]/.test(countdown) ? (
            <Ticker mono value={countdown} charWidth={27} height={50} style={[styles.countdown, styles.darkInk]} />
          ) : (
            <Text mono style={[styles.countdown, styles.darkInk]} adjustsFontSizeToFit numberOfLines={1}>
              {countdown}
            </Text>
          )}
          <View style={styles.lines}>
            <Text variant="xs" weight="semibold" style={styles.darkInk} numberOfLines={1}>
              {`you · ${myLatest ? timeAgo(myLatest.createdAt, now) : "not yet"}`}
            </Text>
            <Text variant="xs" weight="semibold" style={styles.darkInk} numberOfLines={1}>
              {`${firstName(p.name).toLowerCase()} · ${paused ? "hidden" : partnerLatest ? timeAgo(partnerLatest.createdAt, now) : "not yet"}`}
            </Text>
          </View>
        </Card>

        <Card scrollX={scrollX} i={1} colors={[pv.from, pv.to]} onPress={onInterval} ink={pv.ink} label={`Every ${intervalLabel(connection.intervalMinutes)}. Suggest a change.`}>
          <Text variant="sm" weight="bold" style={{ color: pv.ink }}>
            how often
          </Text>
          <View>
            <Text weight="heavy" style={[styles.number, { color: pv.ink }]}>
              {connection.intervalMinutes === 60 ? "1" : String(connection.intervalMinutes)}
            </Text>
            <Text serif variant="lg" style={{ color: pv.ink, marginTop: -6 }}>
              {connection.intervalMinutes === 60 ? "hour, never live" : "minutes, never live"}
            </Text>
          </View>
          <Text variant="xs" weight="bold" style={{ color: pv.ink }}>
            {connection.intervalProposal ? (connection.intervalProposal.byMe ? "your suggestion is waiting" : `${firstName(p.name)} suggested a change`) : "tap to suggest a change"}
          </Text>
        </Card>

        <Card scrollX={scrollX} i={2} colors={["#2A2140", "#17131F"]} label="Both of you said yes. You both see when sharing is on. Either of you can stop anytime.">
          <Text variant="sm" weight="bold">
            the deal
          </Text>
          <View style={styles.promises}>
            <Text variant="md" weight="semibold">🤝 both said yes</Text>
            <Text variant="md" weight="semibold">👀 you both see it</Text>
            <Text variant="md" weight="semibold">✋ either can stop</Text>
          </View>
          <Text serif variant="lg" tone="secondary">
            close, by choice
          </Text>
        </Card>

        <Card scrollX={scrollX} i={3} colors={[mv.from, mv.to]} ink={mv.ink} onPress={onProfile} label={`${total} check-ins together. Opens your profile.`}>
          <Text variant="sm" weight="bold" style={{ color: mv.ink }}>
            your story
          </Text>
          <View>
            <CountUp value={total} delay={300} weight="heavy" style={[styles.number, { color: mv.ink }]} />
            <Text serif variant="lg" style={{ color: mv.ink, marginTop: -6 }}>
              check-ins together
            </Text>
          </View>
          <Text variant="xs" weight="bold" style={{ color: mv.ink }}>
            see your profile
          </Text>
        </Card>
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[3], marginHorizontal: -space[4] },
  pad: { paddingHorizontal: space[5] },
  row: { paddingHorizontal: space[4], gap: space[3] },
  card: { width: W, height: H, borderRadius: radius.xl },
  cardBody: { flex: 1, padding: space[5], justifyContent: "space-between" },
  go: { position: "absolute", top: space[4], right: space[4], width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  darkInk: { color: "#0E1A04" },
  countdown: { fontSize: 44, lineHeight: 50, letterSpacing: -2 },
  number: { fontSize: 64, lineHeight: 64, letterSpacing: -3 },
  lines: { gap: 2 },
  promises: { gap: space[2] },
});
