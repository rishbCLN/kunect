// Your places: the spots you both care about (Home, Work, College), who's at each right now, and
// a quick way to save a new one where you are, or where your partner is.
import * as Location from "expo-location";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { Button } from "../../components/ui/Button";
import { Field } from "../../components/ui/Field";
import { PressableScale } from "../../components/ui/PressableScale";
import { Sheet } from "../../components/ui/Sheet";
import { Text } from "../../components/ui/Text";
import { useNow } from "../../hooks/useNow";
import { distanceMeters, formatDistance } from "../../lib/format";
import { enter, layout } from "../../lib/motion";
import { c, firstName, radius, space } from "../../lib/theme";
import type { ConnectionView, PlaceView, SharedLocation } from "../../lib/types";

const PRESETS: Array<{ emoji: string; name: string }> = [
  { emoji: "🏠", name: "Home" },
  { emoji: "💼", name: "Work" },
  { emoji: "🎓", name: "College" },
  { emoji: "🏋️", name: "Gym" },
  { emoji: "☕", name: "Café" },
  { emoji: "💗", name: "Our spot" },
];
const SIZES = [
  { m: 100, label: "Small", note: "a building" },
  { m: 200, label: "Medium", note: "a block" },
  { m: 500, label: "Large", note: "a campus" },
];

function since(iso: string, now: number): string {
  const m = Math.max(1, Math.round((now - new Date(iso).getTime()) / 60_000));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function PlacesSheet({
  open,
  onClose,
  connection,
  places,
  myLatest,
  partnerLatest,
  pending,
  onAdd,
  onRemove,
  onTurnOnAlerts,
}: {
  open: boolean;
  onClose: () => void;
  connection: ConnectionView;
  places: PlaceView[];
  myLatest: SharedLocation | null;
  partnerLatest: SharedLocation | null;
  pending: string | null;
  onAdd: (place: { name: string; emoji: string | null; lat: number; lng: number; radius: number }) => Promise<boolean>;
  onRemove: (id: string) => Promise<boolean>;
  onTurnOnAlerts: () => void;
}) {
  const now = useNow(30_000);
  const partner = firstName(connection.partner.name);
  const [adding, setAdding] = useState(false);
  const [where, setWhere] = useState<"me" | "partner">("me");
  const [preset, setPreset] = useState(0);
  const [name, setName] = useState(PRESETS[0].name);
  const [size, setSize] = useState(200);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setError(null);
    let spot: { lat: number; lng: number } | null = null;
    if (where === "partner") spot = partnerLatest;
    else {
      // Your phone's fix right now is better than your last share.
      setLocating(true);
      try {
        const perm = await Location.getForegroundPermissionsAsync();
        if (perm.granted) {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
          spot = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        }
      } catch {
        // Falls back to the last share below.
      } finally {
        setLocating(false);
      }
      spot ??= myLatest;
    }
    if (!spot) {
      setError(where === "partner" ? `${partner} hasn't shared a spot yet.` : "Kunect doesn't know where you are yet. Share once first.");
      return;
    }
    const ok = await onAdd({ name: name.trim(), emoji: PRESETS[preset]?.emoji ?? null, lat: spot.lat, lng: spot.lng, radius: size });
    if (ok) setAdding(false);
  }

  function confirmRemove(p: PlaceView) {
    Alert.alert(`Remove ${p.name}?`, `It goes for both of you, and ${partner} gets an alert.`, [
      { text: "Keep it", style: "cancel" },
      { text: "Remove", style: "destructive", onPress: () => onRemove(p.id) },
    ]);
  }

  const alertsOn = connection.sharing.mine.places;
  return (
    <Sheet open={open} onClose={onClose} title="Your places">
      {!alertsOn && (
        <Animated.View entering={enter.down()} style={styles.note}>
          <Text variant="sm" tone="secondary" style={styles.flex}>
            {`${partner} isn't told when you come and go yet. That's your call.`}
          </Text>
          <Button size="sm" variant="lime" onPress={onTurnOnAlerts}>
            Turn on
          </Button>
        </Animated.View>
      )}

      {places.length === 0 && !adding && (
        <Text variant="sm" tone="muted" style={styles.empty}>
          No places yet. Save home first: it's the one most couples use.
        </Text>
      )}

      {places.map((p, i) => {
        const far = myLatest ? formatDistance(distanceMeters(myLatest, p)) : null;
        const who = [p.hereSince.me && `You, ${since(p.hereSince.me, now)}`, p.hereSince.partner && `${partner}, ${since(p.hereSince.partner, now)}`].filter(Boolean).join(" · ");
        return (
          <Animated.View key={p.id} entering={enter.up(i)} layout={layout()} style={styles.place}>
            <View style={[styles.tile, (p.hereSince.me || p.hereSince.partner) && styles.tileHere]}>
              <Text style={styles.emoji}>{p.emoji ?? "📍"}</Text>
            </View>
            <View style={styles.flex}>
              <Text variant="md" weight="bold">
                {p.name}
              </Text>
              <Text variant="xs" tone={who ? "lime" : "muted"}>
                {who ? `here now: ${who}` : `${far ? `${far} from you · ` : ""}${p.radius} m around`}
              </Text>
            </View>
            <PressableScale accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`} onPress={() => confirmRemove(p)} style={styles.remove}>
              <Text variant="sm" tone="muted">
                Remove
              </Text>
            </PressableScale>
          </Animated.View>
        );
      })}

      {adding ? (
        <Animated.View entering={enter.up()} style={styles.form}>
          <View style={styles.chips}>
            {PRESETS.map((p, i) => (
              <PressableScale
                key={p.name}
                accessibilityRole="button"
                accessibilityState={{ selected: preset === i }}
                accessibilityLabel={p.name}
                onPress={() => {
                  setPreset(i);
                  setName(p.name);
                }}
                style={[styles.chip, preset === i && styles.chipOn]}
              >
                <Text variant="sm" weight="semibold" tone={preset === i ? "onLime" : "default"}>{`${p.emoji} ${p.name}`}</Text>
              </PressableScale>
            ))}
          </View>
          <Field label="Name" value={name} onChangeText={setName} maxLength={30} autoCapitalize="words" />
          <Text variant="xs" weight="bold" tone="muted">
            WHERE
          </Text>
          <View style={styles.chips}>
            {(["me", "partner"] as const).map((w) => (
              <PressableScale
                key={w}
                accessibilityRole="button"
                accessibilityState={{ selected: where === w, disabled: w === "partner" && !partnerLatest }}
                disabled={w === "partner" && !partnerLatest}
                onPress={() => setWhere(w)}
                style={[styles.chip, where === w && styles.chipOn, w === "partner" && !partnerLatest && styles.dim]}
              >
                <Text variant="sm" weight="semibold" tone={where === w ? "onLime" : "default"}>
                  {w === "me" ? "Where I am now" : `Where ${partner} is`}
                </Text>
              </PressableScale>
            ))}
          </View>
          <Text variant="xs" weight="bold" tone="muted">
            SIZE
          </Text>
          <View style={styles.chips}>
            {SIZES.map((s) => (
              <PressableScale key={s.m} accessibilityRole="button" accessibilityState={{ selected: size === s.m }} onPress={() => setSize(s.m)} style={[styles.chip, size === s.m && styles.chipOn]}>
                <Text variant="sm" weight="semibold" tone={size === s.m ? "onLime" : "default"}>{`${s.label} · ${s.note}`}</Text>
              </PressableScale>
            ))}
          </View>
          {error && (
            <Text variant="sm" tone="warning">
              {error}
            </Text>
          )}
          <View style={styles.row}>
            <Button variant="lime" icon="map-pin" style={styles.flex} loading={locating || pending === "place"} disabled={!name.trim() || (pending !== null && pending !== "place")} onPress={save}>
              Save place
            </Button>
            <Button variant="glass" onPress={() => setAdding(false)}>
              Cancel
            </Button>
          </View>
        </Animated.View>
      ) : (
        places.length < 10 && (
          <Button variant="glass" icon="plus" block style={styles.add} onPress={() => setAdding(true)}>
            Add a place
          </Button>
        )
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  note: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[3], borderRadius: radius.lg, backgroundColor: c.surface2, marginBottom: space[3] },
  empty: { paddingVertical: space[3] },
  place: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
  tile: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: c.surface3, alignItems: "center", justifyContent: "center" },
  tileHere: { backgroundColor: c.limeSoft, borderWidth: 1, borderColor: c.lime },
  emoji: { fontSize: 22, lineHeight: 28 },
  remove: { paddingVertical: space[2], paddingHorizontal: space[2] },
  form: { gap: space[3], paddingTop: space[3], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  chip: { paddingVertical: space[2], paddingHorizontal: space[3], borderRadius: radius.full, backgroundColor: c.surface3 },
  chipOn: { backgroundColor: c.lime },
  dim: { opacity: 0.4 },
  row: { flexDirection: "row", gap: space[2], alignItems: "center" },
  add: { marginTop: space[3] },
});
