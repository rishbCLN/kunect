// How often you share. Changing it is a suggestion until the other partner agrees.
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { StyleSheet, View, type LayoutRectangle } from "react-native";
import Animated, { ReduceMotion, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSpring, withTiming } from "react-native-reanimated";
import { Button } from "../../components/ui/Button";
import { Banner } from "../../components/ui/Pieces";
import { PressableScale } from "../../components/ui/PressableScale";
import { Sheet } from "../../components/ui/Sheet";
import { Text } from "../../components/ui/Text";
import { intervalLabel } from "../../lib/format";
import { ease, haptic } from "../../lib/motion";
import { BRAND_GRADIENT, c, firstName, radius, space } from "../../lib/theme";
import { ALLOWED_INTERVALS, type ConnectionView } from "../../lib/types";

const NOTE: Record<number, string> = { 5: "very often", 10: "often", 15: "the default", 30: "relaxed", 60: "once an hour" };

/** The highlight's edges: the one in front of the move is stiff, the one behind is loose. */
const LEAD = { damping: 22, stiffness: 480, mass: 0.6, reduceMotion: ReduceMotion.System };
const TRAIL = { damping: 19, stiffness: 190, mass: 0.85, reduceMotion: ReduceMotion.System };

/** What a tile says, drawn the same way in the tile and in the highlight's white copy. */
function TileLabel({ m, current, suggested, onColor }: { m: number; current: number; suggested: boolean; onColor?: boolean }) {
  const selected = m === current;
  return (
    <>
      <Text weight="heavy" style={[styles.num, onColor && { color: c.onBrand }]}>
        {String(m)}
      </Text>
      <Text variant="xs" weight="bold" tone={onColor ? "onBrand" : "secondary"}>
        min
      </Text>
      <Text variant="xs" serif tone={onColor ? "onBrand" : suggested ? "brand" : "muted"} style={styles.note}>
        {selected ? "now" : suggested ? "suggested" : NOTE[m]}
      </Text>
    </>
  );
}

/**
 * The gradient "you are here" block. It doesn't jump between tiles: it travels like a drop of
 * liquid, its leading edges moving first and its trailing edges catching up, so it stretches
 * toward where it's going and then settles. Across rows it stretches in both directions.
 *
 * It sits above the tiles and carries a white copy of every tile's label, clipped to its own
 * shape. So the labels turn white exactly where the block passes under them, letter by letter,
 * instead of every label swapping colour at once.
 */
function Indicator({ rects, current, suggestedAt }: { rects: Record<number, LayoutRectangle>; current: number; suggestedAt?: number }) {
  const reduced = useReducedMotion();
  const rect = rects[current] ?? null;
  const l = useSharedValue(rect?.x ?? 0);
  const t = useSharedValue(rect?.y ?? 0);
  const r = useSharedValue(rect ? rect.x + rect.width : 0);
  const b = useSharedValue(rect ? rect.y + rect.height : 0);
  const seen = useSharedValue(rect ? 1 : 0);
  useEffect(() => {
    if (!rect) return;
    const R = rect.x + rect.width;
    const B = rect.y + rect.height;
    if (!seen.value || reduced) {
      l.value = rect.x;
      t.value = rect.y;
      r.value = R;
      b.value = B;
      seen.value = 1;
      return;
    }
    const right = rect.x > l.value;
    const down = rect.y > t.value;
    l.value = withSpring(rect.x, right ? TRAIL : LEAD);
    r.value = withSpring(R, right ? LEAD : TRAIL);
    t.value = withSpring(rect.y, down ? TRAIL : LEAD);
    b.value = withSpring(B, down ? LEAD : TRAIL);
  }, [rect?.x, rect?.y, rect?.width, rect?.height, reduced]);
  const box = useAnimatedStyle(() => ({ left: l.value, top: t.value, width: r.value - l.value, height: b.value - t.value, opacity: seen.value }));
  // The white labels stay put on the grid while the window over them moves.
  const copy = useAnimatedStyle(() => ({ transform: [{ translateX: -l.value }, { translateY: -t.value }] }));
  return (
    <Animated.View pointerEvents="none" style={[styles.indicator, box]}>
      <LinearGradient colors={BRAND_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Animated.View style={[StyleSheet.absoluteFill, copy]}>
        {ALLOWED_INTERVALS.map((m) => {
          const at = rects[m];
          if (!at) return null;
          return (
            <View key={m} style={[styles.copy, { left: at.x, top: at.y, width: at.width, height: at.height }]}>
              <TileLabel m={m} current={current} suggested={suggestedAt === m} onColor />
            </View>
          );
        })}
      </Animated.View>
    </Animated.View>
  );
}

/**
 * Around the tile your partner suggested: a ripple that runs in from its edge, again and again,
 * like a sonar ping. It asks to be looked at without blinking. Reduce Motion: a still pink edge.
 */
function SuggestedPulse() {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduced) t.value = withRepeat(withTiming(1, { duration: 1500, easing: ease.decelerate }), -1, false);
  }, [reduced, t]);
  const ripple = useAnimatedStyle(() => ({ opacity: reduced ? 0 : 0.9 * (1 - t.value), transform: [{ scale: 1 - 0.22 * t.value }] }));
  return (
    <>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.pulse, { borderColor: c.brand }]} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.pulse, { borderColor: c.brand }, ripple]} />
    </>
  );
}

export function IntervalSheet({
  open,
  onClose,
  connection,
  pending,
  onPropose,
  onAnswer,
}: {
  open: boolean;
  onClose: () => void;
  connection: ConnectionView;
  pending: string | null;
  onPropose: (minutes: number) => void;
  onAnswer: (accept: boolean) => void;
}) {
  const proposal = connection.intervalProposal;
  const partner = firstName(connection.partner.name);
  const busy = pending !== null;
  const current = connection.intervalMinutes;
  const [rects, setRects] = useState<Record<number, LayoutRectangle>>({});

  function choose(m: number) {
    if (busy || m === current) return;
    haptic.select();
    if (proposal && proposal.minutes === m) {
      // Choosing the partner's suggestion is agreeing to it; choosing your own does nothing.
      if (!proposal.byMe) onAnswer(true);
      return;
    }
    onPropose(m);
  }

  return (
    <Sheet open={open} onClose={onClose} title="How often">
      <Text tone="secondary">
        {`You both share your location every ${intervalLabel(current)}. Pick a new time to suggest it; it only changes if ${partner} agrees.`}
      </Text>

      <View style={styles.grid} accessibilityRole="radiogroup" accessibilityLabel="Sharing interval">
        {ALLOWED_INTERVALS.map((m) => {
          const selected = m === current;
          const suggested = proposal?.minutes === m;
          return (
            <PressableScale
              key={m}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: busy }}
              accessibilityLabel={`${intervalLabel(m)}${selected ? ", current" : ""}${suggested ? ", suggested" : ""}`}
              onPress={() => choose(m)}
              scaleTo={0.9}
              onLayout={(e) => {
                const r = e.nativeEvent.layout;
                setRects((all) => (all[m] && all[m].x === r.x && all[m].y === r.y && all[m].width === r.width ? all : { ...all, [m]: r }));
              }}
              style={[styles.tile, { borderColor: c.border, backgroundColor: c.glass }]}
            >
              {suggested && !selected && <SuggestedPulse />}
              <TileLabel m={m} current={current} suggested={suggested} />
            </PressableScale>
          );
        })}
        <Indicator rects={rects} current={current} suggestedAt={proposal?.minutes} />
      </View>

      {proposal &&
        (proposal.byMe ? (
          <Banner
            key="mine"
            emoji="⏳"
            title={`You suggested every ${intervalLabel(proposal.minutes)}`}
            action={
              <Button size="sm" variant="glass" icon="rotate-ccw" loading={pending === "interval"} disabled={busy} onPress={() => onAnswer(false)}>
                Withdraw
              </Button>
            }
          >
            {`It changes only if ${partner} accepts. Until then you keep sharing every ${intervalLabel(current)}.`}
          </Banner>
        ) : (
          <Banner
            key="theirs"
            emoji="💬"
            title={`${partner} suggested every ${intervalLabel(proposal.minutes)}`}
            action={
              <>
                <Button size="sm" variant="lime" icon="check" loading={pending === "interval"} disabled={busy} onPress={() => onAnswer(true)}>
                  Accept
                </Button>
                <Button size="sm" variant="glass" disabled={busy} onPress={() => onAnswer(false)}>
                  {`Keep ${intervalLabel(current)}`}
                </Button>
              </>
            }
          >
            {`Right now you share every ${intervalLabel(current)}. Nothing changes unless you accept.`}
          </Banner>
        ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  tile: { width: "31.5%", aspectRatio: 1, borderRadius: radius.lg, borderWidth: 1.5, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  indicator: { position: "absolute", borderRadius: radius.lg, overflow: "hidden" },
  copy: { position: "absolute", alignItems: "center", justifyContent: "center" },
  pulse: { borderRadius: radius.lg, borderWidth: 2 },
  num: { fontSize: 36, lineHeight: 38, letterSpacing: -1.5, color: c.text },
  note: { marginTop: 2 },
});
