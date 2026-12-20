// "Get there safe": pick where you're going and about how long it'll take. Your partner is told
// you're on your way, when you arrive, and if you're late. While it's on, you share every minute.
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { Button } from "../../components/ui/Button";
import { PressableScale } from "../../components/ui/PressableScale";
import { Sheet } from "../../components/ui/Sheet";
import { Text } from "../../components/ui/Text";
import { useNow } from "../../hooks/useNow";
import { clock } from "../../lib/format";
import { enter } from "../../lib/motion";
import { c, firstName, radius, space } from "../../lib/theme";
import type { ConnectionView, PlaceView, SharedLocation, TripView } from "../../lib/types";

const ETAS = [10, 15, 20, 30, 45, 60, 90];

export function TripSheet({
  open,
  onClose,
  connection,
  places,
  partnerLatest,
  trip,
  pending,
  onStart,
  onExtend,
  onEnd,
  onAddPlace,
}: {
  open: boolean;
  onClose: () => void;
  connection: ConnectionView;
  places: PlaceView[];
  partnerLatest: SharedLocation | null;
  trip: TripView | null;
  pending: string | null;
  onStart: (t: { placeId?: string; to?: "partner"; minutes: number }) => Promise<boolean>;
  onExtend: (minutes: number) => void;
  onEnd: () => void;
  onAddPlace: () => void;
}) {
  const now = useNow(1000);
  const partner = firstName(connection.partner.name);
  const [dest, setDest] = useState<string | null>(null); // a place id, or "partner"
  const [eta, setEta] = useState(20);

  if (trip) {
    const left = new Date(trip.dueAt).getTime() - now;
    return (
      <Sheet open={open} onClose={onClose} title="Get there safe">
        <Animated.View entering={enter.up()} style={styles.live}>
          <Text style={styles.big}>{trip.emoji ?? "📍"}</Text>
          <Text variant="lg" weight="bold" align="center">{`On your way to ${trip.to}`}</Text>
          <Text mono style={[styles.timer, left < 0 && { color: c.warning }]}>
            {left >= 0 ? clock(left) : `+${clock(-left)}`}
          </Text>
          <Text variant="sm" tone="secondary" align="center">
            {left >= 0
              ? `${partner} is told when you arrive. You're sharing every minute until then.`
              : `${partner} has been told you're running late. Add time if you're fine.`}
          </Text>
        </Animated.View>
        <View style={styles.row}>
          {[15, 30, 60].map((m) => (
            <Button key={m} variant="glass" size="sm" style={styles.flex} disabled={pending !== null} loading={pending === "trip"} onPress={() => onExtend(m)}>
              {`+${m} min`}
            </Button>
          ))}
        </View>
        <Button variant="danger" block style={styles.gap} loading={pending === "trip-end"} disabled={pending !== null} onPress={onEnd}>
          End trip
        </Button>
      </Sheet>
    );
  }

  const options: Array<{ id: string; emoji: string; name: string; disabled?: boolean }> = [
    ...places.map((p) => ({ id: p.id, emoji: p.emoji ?? "📍", name: p.name })),
    { id: "partner", emoji: "💗", name: `To ${partner}`, disabled: !partnerLatest },
  ];
  return (
    <Sheet open={open} onClose={onClose} title="Get there safe">
      <Text variant="sm" tone="secondary" style={styles.lead}>
        {`Tell ${partner} where you're headed. They hear when you arrive, or if you're late. Until then you share every minute.`}
      </Text>
      <Text variant="xs" weight="bold" tone="muted">
        WHERE TO
      </Text>
      <View style={styles.chips}>
        {options.map((o) => (
          <PressableScale
            key={o.id}
            accessibilityRole="button"
            accessibilityState={{ selected: dest === o.id, disabled: !!o.disabled }}
            disabled={o.disabled}
            onPress={() => setDest(o.id)}
            style={[styles.chip, dest === o.id && styles.chipOn, o.disabled && styles.dim]}
          >
            <Text variant="sm" weight="semibold" tone={dest === o.id ? "onLime" : "default"}>{`${o.emoji} ${o.name}`}</Text>
          </PressableScale>
        ))}
        <PressableScale accessibilityRole="button" onPress={onAddPlace} style={styles.chip}>
          <Text variant="sm" weight="semibold" tone="muted">
            + a place
          </Text>
        </PressableScale>
      </View>
      <Text variant="xs" weight="bold" tone="muted" style={styles.gap}>
        THERE IN ABOUT
      </Text>
      <View style={styles.chips}>
        {ETAS.map((m) => (
          <PressableScale key={m} accessibilityRole="button" accessibilityState={{ selected: eta === m }} onPress={() => setEta(m)} style={[styles.chip, eta === m && styles.chipOn]}>
            <Text variant="sm" weight="semibold" tone={eta === m ? "onLime" : "default"}>
              {m < 60 ? `${m} min` : m === 60 ? "1 h" : "1 h 30"}
            </Text>
          </PressableScale>
        ))}
      </View>
      <Button
        variant="lime"
        emoji="🧭"
        block
        style={styles.gap}
        disabled={!dest || (pending !== null && pending !== "trip")}
        loading={pending === "trip"}
        onPress={async () => {
          if (!dest) return;
          const ok = await onStart(dest === "partner" ? { to: "partner", minutes: eta } : { placeId: dest, minutes: eta });
          if (ok) setDest(null);
        }}
      >
        {"I'm on my way"}
      </Button>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  lead: { marginBottom: space[4] },
  gap: { marginTop: space[4] },
  live: { alignItems: "center", gap: space[2], paddingVertical: space[4] },
  big: { fontSize: 48, lineHeight: 58 },
  timer: { fontSize: 44, lineHeight: 52, color: c.lime },
  row: { flexDirection: "row", gap: space[2] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2], marginTop: space[2] },
  chip: { paddingVertical: space[2], paddingHorizontal: space[3], borderRadius: radius.full, backgroundColor: c.surface3 },
  chipOn: { backgroundColor: c.lime },
  dim: { opacity: 0.4 },
});
