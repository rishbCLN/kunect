// How often you share. Changing it is a suggestion until the other partner agrees.
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { StyleSheet, View, type LayoutRectangle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { Button } from "../../components/ui/Button";
import { Banner } from "../../components/ui/Pieces";
import { PressableScale } from "../../components/ui/PressableScale";
import { Sheet } from "../../components/ui/Sheet";
import { Text } from "../../components/ui/Text";
import { intervalLabel } from "../../lib/format";
import { haptic, springs } from "../../lib/motion";
import { BRAND_GRADIENT, c, firstName, radius, space } from "../../lib/theme";
import { ALLOWED_INTERVALS, type ConnectionView } from "../../lib/types";

const NOTE: Record<number, string> = { 5: "very often", 10: "often", 15: "the default", 30: "relaxed", 60: "once an hour" };

/**
 * The gradient "you are here" block. It doesn't jump between tiles: it springs from the old
 * one to the new one, stretching a little on the way, when the interval changes.
 */
function Indicator({ rect }: { rect: LayoutRectangle | null }) {
  const x = useSharedValue(rect?.x ?? 0);
  const y = useSharedValue(rect?.y ?? 0);
  const w = useSharedValue(rect?.width ?? 0);
  const h = useSharedValue(rect?.height ?? 0);
  const seen = useSharedValue(rect ? 1 : 0);
  useEffect(() => {
    if (!rect) return;
    if (!seen.value) {
      x.value = rect.x;
      y.value = rect.y;
      w.value = rect.width;
      h.value = rect.height;
      seen.value = 1;
      return;
    }
    x.value = withSpring(rect.x, springs.snappy);
    y.value = withSpring(rect.y, springs.snappy);
    w.value = withSpring(rect.width, springs.snappy);
    h.value = withSpring(rect.height, springs.snappy);
  }, [rect, x, y, w, h, seen]);
  const style = useAnimatedStyle(() => ({ left: x.value, top: y.value, width: w.value, height: h.value, opacity: seen.value }));
  return (
    <Animated.View pointerEvents="none" style={[styles.indicator, style]}>
      <LinearGradient colors={BRAND_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.round]} />
    </Animated.View>
  );
}

/** A soft pulse around the tile your partner suggested, so it asks to be looked at. */
function SuggestedPulse() {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduced) t.value = withRepeat(withSequence(withTiming(1, { duration: 900 }), withTiming(0, { duration: 900 })), -1, false);
  }, [reduced, t]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + 0.65 * t.value, transform: [{ scale: 1 + 0.04 * t.value }] }));
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.pulse, { borderColor: c.brand }, style]} />;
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
        <Indicator rect={rects[current] ?? null} />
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
              style={[styles.tile, { borderColor: selected ? "transparent" : c.border, backgroundColor: selected ? "transparent" : c.glass }]}
            >
              {suggested && !selected && <SuggestedPulse />}
              <Text weight="heavy" style={styles.num}>
                {m === 60 ? "60" : String(m)}
              </Text>
              <Text variant="xs" weight="bold" tone={selected ? "onBrand" : "secondary"}>
                min
              </Text>
              <Text variant="xs" serif tone={selected ? "onBrand" : suggested ? "brand" : "muted"} style={styles.note}>
                {selected ? "now" : suggested ? "suggested" : NOTE[m]}
              </Text>
            </PressableScale>
          );
        })}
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
  round: { borderRadius: radius.lg },
  indicator: { position: "absolute", borderRadius: radius.lg },
  pulse: { borderRadius: radius.lg, borderWidth: 2 },
  num: { fontSize: 36, lineHeight: 38, letterSpacing: -1.5, color: c.text },
  note: { marginTop: 2 },
});
