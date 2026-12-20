// Nudges: send one with a tap from the sheet; receive one as a haptic pattern that matches its
// feeling and a burst of it floating up the screen.
import { useEffect, useRef, useState } from "react";
import { StyleSheet, useWindowDimensions, Vibration, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { PressableScale } from "../../components/ui/PressableScale";
import { Sheet } from "../../components/ui/Sheet";
import { Text } from "../../components/ui/Text";
import { useToast } from "../../components/ui/Toast";
import { haptic } from "../../lib/motion";
import { c, radius, space } from "../../lib/theme";
import type { NudgeKind, NudgeState } from "../../lib/types";

export const NUDGE: Record<NudgeKind, { emoji: string; label: string; heard: string; pattern: number[] }> = {
  thinking: { emoji: "💗", label: "Thinking of you", heard: "is thinking of you", pattern: [0, 90, 120, 90] }, // a heartbeat
  hug: { emoji: "🫂", label: "Hug", heard: "sent you a hug", pattern: [0, 700] }, // one long squeeze
  kiss: { emoji: "😘", label: "Kiss", heard: "sent you a kiss", pattern: [0, 40, 80, 40, 80, 40] }, // little pecks
  wave: { emoji: "👋", label: "Hi", heard: "says hi", pattern: [0, 60, 160, 60] },
};

export function NudgeSheet({ open, onClose, partner, state, onSend }: { open: boolean; onClose: () => void; partner: string; state: NudgeState | null; onSend: (k: NudgeKind) => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={`Send ${partner} a nudge`}>
      <Text variant="sm" tone="secondary" style={styles.lead}>
        {`One tap. ${partner}'s phone buzzes with it, even when Kunect is closed.`}
      </Text>
      <View style={styles.grid}>
        {(Object.keys(NUDGE) as NudgeKind[]).map((k) => (
          <PressableScale key={k} accessibilityRole="button" accessibilityLabel={`Send ${NUDGE[k].label}`} onPress={() => onSend(k)} style={styles.cell} tilt={2}>
            <Text style={styles.emoji}>{NUDGE[k].emoji}</Text>
            <Text variant="sm" weight="bold">
              {NUDGE[k].label}
            </Text>
          </PressableScale>
        ))}
      </View>
      {state && (
        <Text variant="sm" tone="muted" align="center" style={styles.count}>
          {`In the last day: you sent ${state.day.mine}, ${partner} sent ${state.day.partner}.`}
        </Text>
      )}
    </Sheet>
  );
}

function Floater({ emoji, i, w, h }: { emoji: string; i: number; w: number; h: number }) {
  const t = useSharedValue(0);
  const x = useRef((Math.random() - 0.5) * w * 0.8).current;
  const drift = useRef((Math.random() - 0.5) * 80).current;
  useEffect(() => {
    t.value = withDelay(i * 90, withTiming(1, { duration: 1800 + Math.random() * 600, easing: Easing.out(Easing.cubic) }));
  }, [t, i]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value < 0.15 ? t.value / 0.15 : 1 - (t.value - 0.15) / 0.85,
    transform: [{ translateX: x + drift * t.value }, { translateY: -t.value * h * 0.55 }, { scale: 0.6 + t.value * 0.9 }, { rotate: `${drift * t.value * 0.3}deg` }],
  }));
  return <Animated.Text style={[styles.floater, style]}>{emoji}</Animated.Text>;
}

/** Emoji floating up the screen for a moment. */
export function Burst({ burst }: { burst: { id: number | string; emoji: string } | null }) {
  const reduced = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const [shown, setShown] = useState<typeof burst>(null);
  useEffect(() => {
    if (!burst || reduced) return;
    setShown(burst);
    const t = setTimeout(() => setShown(null), 2800);
    return () => clearTimeout(t);
  }, [burst?.id]);
  if (!shown) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.burst]}>
      {Array.from({ length: 10 }, (_, i) => (
        <Floater key={`${shown.id}-${i}`} emoji={shown.emoji} i={i} w={width} h={height} />
      ))}
    </View>
  );
}

/** Plays when a new nudge from your partner arrives (not for ones already there at launch). */
export function NudgeBurst({ last, partner }: { last: NudgeState["lastFromPartner"]; partner: string }) {
  const toast = useToast();
  const seen = useRef<number | null | undefined>(undefined);
  const [burst, setBurst] = useState<{ id: number; emoji: string } | null>(null);
  useEffect(() => {
    const id = last?.id ?? null;
    if (seen.current === undefined) {
      seen.current = id; // first load: whatever's there is old news
      return;
    }
    if (!last || id === seen.current) return;
    seen.current = id;
    Vibration.vibrate(NUDGE[last.kind].pattern);
    toast(`${NUDGE[last.kind].emoji} ${partner} ${NUDGE[last.kind].heard}`, "info");
    haptic.success();
    setBurst({ id: last.id, emoji: NUDGE[last.kind].emoji });
  }, [last?.id]);
  return <Burst burst={burst} />;
}

/** The moment your shares put you together: hearts, and a long happy buzz. */
export function TogetherBurst({ since }: { since: string | null }) {
  const seen = useRef<string | null | undefined>(undefined);
  const [burst, setBurst] = useState<{ id: string; emoji: string } | null>(null);
  useEffect(() => {
    if (seen.current === undefined) {
      seen.current = since;
      return;
    }
    if (since && since !== seen.current) {
      Vibration.vibrate([0, 80, 60, 80, 60, 300]);
      setBurst({ id: since, emoji: "💞" });
    }
    seen.current = since;
  }, [since]);
  return <Burst burst={burst} />;
}

const styles = StyleSheet.create({
  lead: { marginBottom: space[4] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  cell: { flexBasis: "46%", flexGrow: 1, alignItems: "center", paddingVertical: space[5], borderRadius: radius.xl, backgroundColor: c.surface2, gap: space[1] },
  emoji: { fontSize: 40, lineHeight: 48 },
  count: { marginTop: space[4] },
  burst: { zIndex: 40, elevation: 40, alignItems: "center", justifyContent: "flex-end", paddingBottom: 80 },
  floater: { position: "absolute", bottom: 80, fontSize: 44 },
});
