// Get there safe: plan a trip, or see the one that's on.
//
// Planning, top to bottom: where to (a saved place, your partner, or a pin you drop on a map),
// how you're travelling (Walk, Cab, Auto), the cab or auto's number plate typed onto a plate,
// and a ruler to set how long it'll take, which starts at Kunect's estimate for that distance
// and way of travelling. Each part arrives as the one before it is answered, so the sheet grows
// with her decisions instead of showing everything at once.
//
// While a trip is on, the sheet shows the trip card with its controls.
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { Button } from "../../components/ui/Button";
import { PressableScale } from "../../components/ui/PressableScale";
import { Sheet } from "../../components/ui/Sheet";
import { Text } from "../../components/ui/Text";
import { distanceMeters, formatDistance } from "../../lib/format";
import { enter, exit, haptic, layout } from "../../lib/motion";
import { c, firstName, radius, space } from "../../lib/theme";
import { estimateMinutes, readPlate } from "../../lib/trip";
import type { ConnectionView, PlaceView, Persona, SharedLocation, TripMode, TripView } from "../../lib/types";
import { EtaDial } from "./trip/EtaDial";
import { ModeSwitch } from "./trip/ModeSwitch";
import { PinPicker } from "./trip/PinPicker";
import { PlateField } from "./trip/PlateField";
import { TripCard } from "./trip/TripCard";

export type { TripPlan } from "../../hooks/useKunect";
import type { TripPlan } from "../../hooks/useKunect";

type Dest = { kind: "place"; id: string } | { kind: "partner" } | { kind: "pin" };

function Label({ children }: { children: string }) {
  return (
    <Text variant="xs" weight="bold" tone="muted" caps style={styles.label}>
      {children}
    </Text>
  );
}

export function TripSheet({
  open,
  onClose,
  me,
  connection,
  places,
  myLatest,
  partnerLatest,
  trip,
  pending,
  now,
  onStart,
  onExtend,
  onEnd,
  onFine,
  onAddPlace,
}: {
  open: boolean;
  onClose: () => void;
  me: Persona;
  connection: ConnectionView;
  places: PlaceView[];
  myLatest: SharedLocation | null;
  partnerLatest: SharedLocation | null;
  trip: TripView | null;
  pending: string | null;
  now: number;
  onStart: (t: TripPlan) => Promise<boolean>;
  onExtend: (minutes: number) => void;
  onEnd: () => void;
  onFine: () => void;
  onAddPlace: () => void;
}) {
  const partner = firstName(connection.partner.name);
  const [dest, setDest] = useState<Dest | null>(null);
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(null);
  const [mode, setMode] = useState<TripMode>("cab");
  const [plate, setPlate] = useState("");
  const [minutes, setMinutes] = useState(20);
  const [touched, setTouched] = useState(false);

  // Where the trip ends, as a spot, so Kunect can estimate how long it'll take.
  const target = useMemo(() => {
    if (!dest) return null;
    if (dest.kind === "partner") return partnerLatest;
    if (dest.kind === "pin") return pin;
    return places.find((p) => p.id === dest.id) ?? null;
  }, [dest, pin, places, partnerLatest]);
  const metres = target && myLatest ? distanceMeters(myLatest, target) : null;
  const estimate = metres != null ? estimateMinutes(metres, mode) : null;

  // The ruler follows the estimate until she moves it herself.
  useEffect(() => {
    if (estimate != null && !touched) setMinutes(estimate);
  }, [estimate, touched]);

  // A new plan each time the sheet opens.
  useEffect(() => {
    if (!open) return;
    setTouched(false);
    setPlate("");
  }, [open]);

  if (trip) {
    return (
      <Sheet open={open} onClose={onClose} title="Get there safe">
        <TripCard trip={trip} traveller={me} mine partnerName={connection.partner.name} now={now} pending={pending} onExtend={onExtend} onEnd={onEnd} onFine={onFine} />
        <View style={styles.row}>
          {[30, 60].map((m) => (
            <Button key={m} variant="glass" size="sm" style={styles.flex} disabled={pending !== null} onPress={() => onExtend(m)}>
              {`+${m} min`}
            </Button>
          ))}
        </View>
        <Text variant="xs" tone="muted" style={styles.note}>
          {`Keep Kunect open in the background. Swiping it away stops your trip, and then ${partner} is told your phone went quiet.`}
        </Text>
      </Sheet>
    );
  }

  const plateInfo = readPlate(plate);
  const plateError = plate.length >= 8 && !plateInfo.valid ? "That doesn't look like a number plate yet." : null;
  const startSpot = myLatest ?? partnerLatest ?? places[0] ?? null;
  const ready = !!target && !plateError;

  const options: Array<{ key: string; emoji: string; name: string; sub?: string; dest: Dest; disabled?: boolean }> = [
    ...places.map((p) => ({
      key: p.id,
      emoji: p.emoji ?? "📍",
      name: p.name,
      dest: { kind: "place", id: p.id } as Dest,
      sub: myLatest ? formatDistance(distanceMeters(myLatest, p)) : undefined,
    })),
    {
      key: "partner",
      emoji: "💗",
      name: partner,
      dest: { kind: "partner" },
      disabled: !partnerLatest,
      sub: partnerLatest && myLatest ? formatDistance(distanceMeters(myLatest, partnerLatest)) : undefined,
    },
    { key: "pin", emoji: "📍", name: "Drop a pin", dest: { kind: "pin" }, disabled: !startSpot },
  ];
  const isOn = (d: Dest) => !!dest && dest.kind === d.kind && (d.kind !== "place" || (dest.kind === "place" && dest.id === d.id));

  return (
    <Sheet open={open} onClose={onClose} title="Get there safe">
      <Text tone="secondary" style={styles.lead}>
        {`For cabs, autos and walks home. ${partner} watches your trip live and is told when you arrive, or if anything looks wrong.`}
      </Text>

      <Label>Where to</Label>
      <View style={styles.chips}>
        {options.map((o, i) => (
          <Animated.View key={o.key} entering={enter.pop(i)}>
            <PressableScale
              accessibilityRole="radio"
              accessibilityState={{ checked: isOn(o.dest), disabled: !!o.disabled }}
              accessibilityLabel={o.name}
              disabled={o.disabled}
              onPress={() => {
                haptic.select();
                setDest(o.dest);
              }}
              style={[styles.chip, isOn(o.dest) && styles.chipOn, o.disabled && styles.dim]}
            >
              <Text style={styles.chipEmoji}>{o.emoji}</Text>
              <View>
                <Text variant="sm" weight="bold" tone={isOn(o.dest) ? "onLime" : "default"}>
                  {o.name}
                </Text>
                {o.sub && (
                  <Text variant="xs" style={{ color: isOn(o.dest) ? "rgba(18,20,10,0.6)" : c.text3 }}>
                    {o.sub}
                  </Text>
                )}
              </View>
            </PressableScale>
          </Animated.View>
        ))}
        <PressableScale accessibilityRole="button" onPress={onAddPlace} style={styles.chip}>
          <Text variant="sm" weight="semibold" tone="muted" style={styles.addPlace}>
            + save a place
          </Text>
        </PressableScale>
      </View>

      {dest?.kind === "pin" && startSpot && (
        <Animated.View entering={enter.up()} exiting={exit.fade()} layout={layout()} style={styles.gap}>
          <PinPicker start={startSpot} onPick={setPin} />
        </Animated.View>
      )}

      {dest && (
        <Animated.View entering={enter.up(0, 60)} layout={layout()} style={styles.gapBig}>
          <Label>How</Label>
          <ModeSwitch
            value={mode}
            onChange={(m) => {
              setMode(m);
              if (m === "walk") setPlate("");
            }}
          />
        </Animated.View>
      )}

      {dest && mode !== "walk" && (
        <Animated.View entering={enter.up()} exiting={exit.fade()} layout={layout()} style={styles.gapBig}>
          <Label>{mode === "cab" ? "The cab's number plate" : "The auto's number plate"}</Label>
          <PlateField value={plate} onChange={setPlate} error={plateError} />
        </Animated.View>
      )}

      {dest && (
        <Animated.View entering={enter.up(0, 120)} layout={layout()} style={styles.gapBig}>
          <Label>There in about</Label>
          <EtaDial
            value={minutes}
            estimate={estimate}
            onChange={(m) => {
              setTouched(true);
              setMinutes(m);
            }}
          />
          {metres != null && (
            <Text variant="xs" tone="muted" style={styles.note}>
              {`${formatDistance(metres)} away in a straight line, so about ${estimate} min. Drag the ruler if you know better.`}
            </Text>
          )}
        </Animated.View>
      )}

      <Animated.View layout={layout()} style={styles.gapBig}>
        <Button
          variant="lime"
          size="lg"
          emoji="🧭"
          block
          disabled={!ready || (pending !== null && pending !== "trip")}
          loading={pending === "trip"}
          onPress={async () => {
            if (!dest || !target) return;
            const base = { minutes, mode, ...(mode !== "walk" && plateInfo.valid ? { plate: plateInfo.clean } : {}) };
            const plan: TripPlan =
              dest.kind === "partner" ? { ...base, to: "partner" } : dest.kind === "pin" ? { ...base, pin: { lat: target.lat, lng: target.lng } } : { ...base, placeId: dest.id };
            if (await onStart(plan)) setDest(null);
          }}
        >
          Start trip
        </Button>
        <Text variant="xs" tone="muted" align="center" style={styles.note}>
          {`Sends ${partner} your spot and battery every minute until you arrive. If you're late, head away or stop for long, Kunect asks you first.`}
        </Text>
      </Animated.View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  lead: { marginBottom: space[4] },
  label: { marginBottom: space[2] },
  gap: { marginTop: space[3] },
  gapBig: { marginTop: space[5] },
  note: { marginTop: space[2] },
  row: { flexDirection: "row", gap: space[2], marginTop: space[3] },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingVertical: space[2],
    paddingLeft: space[2],
    paddingRight: space[4],
    borderRadius: radius.full,
    backgroundColor: c.surface3,
    minHeight: 44,
  },
  chipEmoji: { fontSize: 20, lineHeight: 24, width: 28, textAlign: "center" },
  addPlace: { paddingLeft: space[2] },
  chipOn: { backgroundColor: c.lime },
  dim: { opacity: 0.4 },
});
