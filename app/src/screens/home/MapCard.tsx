// Where you both were at the last share, on a dark map. Never live: it changes only when a
// share arrives. Pins are your avatars, so you can tell who is who at a glance.
import { BlurView } from "expo-blur";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import MapView, { Circle, Marker } from "react-native-maps";
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { RollingText } from "../../components/motion/RollingText";
import { dur, ease, enter, springs } from "../../lib/motion";
import { Avatar } from "../../components/ui/Avatar";
import { IconButton } from "../../components/ui/IconButton";
import { Text } from "../../components/ui/Text";
import { distanceMeters, formatDistance, timeAgo } from "../../lib/format";
import { c, firstName, radius, space, VIBE, vibeOf } from "../../lib/theme";
import { PressableScale } from "../../components/ui/PressableScale";
import type { ConnectionView, Persona, PlaceView, SharedLocation } from "../../lib/types";

interface Point {
  key: "me" | "partner";
  person: Persona;
  loc: SharedLocation;
}

/** Google Maps (Android) dark style; Apple Maps on iPhone follows `userInterfaceStyle`. */
export const DARK_MAP = [
  { elementType: "geometry", stylers: [{ color: "#16141c" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#8d859b" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#0a090e" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#2b2735" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#3a2c4a" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#0d1622" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
];

/**
 * A pin that drops in with a bounce when a new share arrives, and sends out a ripple, so you
 * notice that something changed without the map ever moving live.
 */
function Pin({ person, partner }: { person: Persona; partner: boolean }) {
  const v = VIBE[vibeOf(person)];
  const drop = useSharedValue(0);
  const ripple = useSharedValue(0);
  useEffect(() => {
    drop.value = withSpring(1, springs.bouncy);
    ripple.value = withDelay(220, withTiming(1, { duration: 1100, easing: ease.decelerate }));
  }, [drop, ripple]);
  const body = useAnimatedStyle(() => ({
    opacity: Math.min(1, drop.value * 2),
    transform: [{ translateY: (1 - drop.value) * -36 }, { scale: 0.6 + 0.4 * drop.value }],
  }));
  const ring = useAnimatedStyle(() => ({ opacity: 0.55 * (1 - ripple.value), transform: [{ scale: 0.6 + ripple.value * 1.6 }] }));
  return (
    <View style={styles.pinWrap}>
      <Animated.View style={[styles.pinHalo, { backgroundColor: v.to }, partner ? styles.haloOn : styles.haloOff, ring]} />
      <Animated.View style={[styles.pinBody, body]}>
        <View style={styles.pinBorder}>
          <Avatar person={person} size={38} />
        </View>
        <View style={styles.pinTail} />
      </Animated.View>
    </View>
  );
}

export function MapCard({
  connection,
  me,
  myLatest,
  partnerLatest,
  now,
  places,
  onPlaces,
}: {
  connection: ConnectionView;
  me: Persona;
  myLatest: SharedLocation | null;
  partnerLatest: SharedLocation | null;
  now: number;
  places: PlaceView[];
  onPlaces: () => void;
}) {
  const map = useRef<MapView>(null);
  const partner = connection.partner;
  const points = useMemo<Point[]>(() => {
    const list: Point[] = [];
    if (partnerLatest) list.push({ key: "partner", person: partner, loc: partnerLatest });
    if (myLatest) list.push({ key: "me", person: me, loc: myLatest });
    return list;
  }, [partnerLatest, myLatest, partner, me]);

  function fit() {
    if (!points.length) return;
    map.current?.fitToCoordinates(
      points.map((p) => ({ latitude: p.loc.lat, longitude: p.loc.lng })),
      { edgePadding: { top: 110, right: 80, bottom: 90, left: 80 }, animated: true },
    );
  }

  // The map never follows a pin around, but when someone new appears on it (your partner's
  // first share, or sharing coming back after a pause) it frames both of you once, so their pin
  // isn't left off screen.
  const ready = useRef(false);
  const shownCount = useRef(points.length);
  useEffect(() => {
    if (ready.current && points.length > shownCount.current) fit();
    shownCount.current = points.length;
  }, [points.length]);

  const first = points[0]?.loc;
  // Map markers are drawn as still images on the phone for speed. While a pin is dropping in,
  // let the map redraw it every frame; afterwards, freeze it again.
  const shareKey = points.map((p) => p.loc.createdAt).join("|");
  const [animating, setAnimating] = useState(true);
  useEffect(() => {
    setAnimating(true);
    const t = setTimeout(() => setAnimating(false), 1500);
    return () => clearTimeout(t);
  }, [shareKey]);
  const distance = myLatest && partnerLatest ? formatDistance(distanceMeters(myLatest, partnerLatest)) : null;

  return (
    <View style={styles.card} accessibilityLabel="Map of the latest shared locations">
      {first ? (
        <MapView
          ref={map}
          style={StyleSheet.absoluteFill}
          initialRegion={{ latitude: first.lat, longitude: first.lng, latitudeDelta: 0.05, longitudeDelta: 0.05 }}
          onMapReady={() => {
            ready.current = true;
            fit();
          }}
          userInterfaceStyle="dark"
          customMapStyle={DARK_MAP}
          showsPointsOfInterests={false}
          toolbarEnabled={false}
        >
          {points.map((p) => (
            <Marker
              key={`${p.key}-${p.loc.createdAt}`}
              coordinate={{ latitude: p.loc.lat, longitude: p.loc.lng }}
              title={p.key === "me" ? "You" : p.person.name}
              description={`Shared ${timeAgo(p.loc.createdAt, now)}`}
              anchor={{ x: 0.5, y: 0.9 }}
              tracksViewChanges={animating}
            >
              <Pin person={p.person} partner={p.key === "partner"} />
            </Marker>
          ))}
          {places.map((pl) => (
            <Circle
              key={`place-${pl.id}`}
              center={{ latitude: pl.lat, longitude: pl.lng }}
              radius={pl.radius}
              strokeColor="rgba(200,255,77,0.55)"
              fillColor="rgba(200,255,77,0.08)"
              strokeWidth={1}
            />
          ))}
          {places.map((pl) => (
            <Marker key={`placepin-${pl.id}`} coordinate={{ latitude: pl.lat, longitude: pl.lng }} title={pl.name} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
              <View style={styles.placePin}>
                <Text style={styles.placeEmoji}>{pl.emoji ?? "📍"}</Text>
              </View>
            </Marker>
          ))}
          {points.map((p) =>
            p.loc.accuracy != null && p.loc.accuracy < 2000 ? (
              <Circle
                key={`acc-${p.key}`}
                center={{ latitude: p.loc.lat, longitude: p.loc.lng }}
                radius={p.loc.accuracy}
                strokeColor={VIBE[vibeOf(p.person)].to}
                fillColor="rgba(255,255,255,0.06)"
                strokeWidth={1}
              />
            ) : null,
          )}
        </MapView>
      ) : (
        <View style={styles.empty}>
          <Text style={styles.emptyEmoji}>🗺️</Text>
          <Text variant="lg" weight="bold">
            No pins yet
          </Text>
          <Text variant="sm" tone="muted" align="center">
            Your spots show up here after the first share. Your phone asks you first.
          </Text>
        </View>
      )}

      <View style={styles.overlay} pointerEvents="box-none">
        {partnerLatest ? (
          <Animated.View entering={enter.down()} style={styles.chip}>
            <Ping at={partnerLatest.createdAt} color={VIBE[vibeOf(partner)].to}>
              <Avatar person={partner} size={24} />
            </Ping>
            <Text variant="sm" weight="semibold">
              {firstName(partner.name)}
            </Text>
            <RollingText variant="sm" tone="secondary">
              {timeAgo(partnerLatest.createdAt, now)}
            </RollingText>
          </Animated.View>
        ) : (
          <View />
        )}
        {points.length > 0 && <IconButton icon="crosshair" label="Show both on the map" tone="dark" onPress={fit} />}
      </View>

      {distance && !connection.paused && (
        <Animated.View entering={enter.up()} style={styles.distance} pointerEvents="none">
          <Text variant="sm">📍</Text>
          <RollingText variant="sm" weight="bold">
            {`${distance} apart`}
          </RollingText>
        </Animated.View>
      )}

      <PressableScale accessibilityRole="button" accessibilityLabel={`Your places: ${places.length}`} onPress={onPlaces} style={styles.placesBtn}>
        <Text variant="sm">🏡</Text>
        <Text variant="sm" weight="bold">
          {places.length ? `Places · ${places.length}` : "Add places"}
        </Text>
      </PressableScale>

      <Fog on={!!connection.paused} />
    </View>
  );
}

/**
 * A fresh share from your partner: a ring in their colour pings out from their little avatar,
 * twice, so you notice the map changed without anything moving on it. Never on first show.
 */
function Ping({ at, color, children }: { at: string; color: string; children: ReactNode }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduced) return;
    t.value = 0;
    t.value = withRepeat(withTiming(1, { duration: 900, easing: ease.decelerate }), 2, false);
  }, [at]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.9 * (1 - t.value), transform: [{ scale: 1 + 1.4 * t.value }] }));
  return (
    <View>
      <Animated.View pointerEvents="none" style={[styles.ping, { borderColor: color }, ring]} />
      {children}
    </View>
  );
}

/**
 * Pausing doesn't drop a screen over the map: the fog thickens. The blur grows from nothing to
 * full while the dark veil deepens, then the message rises into the middle. Resuming clears the
 * fog the same way, message first. Reduce Motion: it fades.
 */
function Fog({ on }: { on: boolean }) {
  const [mounted, setMounted] = useState(on);
  const fog = useSharedValue(on ? 1 : 0);
  useEffect(() => {
    if (on) {
      setMounted(true);
      fog.value = withTiming(1, { duration: dur.slower, easing: ease.decelerate });
    } else if (mounted) {
      fog.value = withTiming(0, { duration: dur.slow, easing: ease.accelerate }, (done) => {
        if (done) runOnJS(setMounted)(false);
      });
    }
  }, [on]);
  const blur = useAnimatedProps(() => ({ intensity: 28 * fog.value }));
  const veil = useAnimatedStyle(() => ({ opacity: fog.value }));
  const message = useAnimatedStyle(() => ({
    opacity: interpolate(fog.value, [0.5, 1], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(fog.value, [0.5, 1], [14, 0], Extrapolation.CLAMP) }, { scale: interpolate(fog.value, [0.5, 1], [0.96, 1], Extrapolation.CLAMP) }],
  }));
  if (!mounted) return null;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <ABlurView animatedProps={blur} tint="dark" style={StyleSheet.absoluteFill} />
      <Animated.View style={[StyleSheet.absoluteFill, styles.pausedVeil, veil]}>
        <Animated.View style={[styles.veilText, message]}>
          <Text style={styles.emptyEmoji}>🙈</Text>
          <Text variant="lg" weight="bold" align="center">
            Hidden for both of you
          </Text>
          <Text variant="sm" tone="secondary" align="center">
            No one's spot shows while sharing is paused.
          </Text>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const ABlurView = Animated.createAnimatedComponent(BlurView);

const glass = { backgroundColor: "rgba(10,9,14,0.72)", borderColor: c.borderStrong, borderWidth: StyleSheet.hairlineWidth } as const;

const styles = StyleSheet.create({
  card: { height: 360, borderRadius: radius.xxl, overflow: "hidden", backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: space[2], padding: space[8] },
  emptyEmoji: { fontSize: 44, lineHeight: 52 },
  overlay: { position: "absolute", top: space[4], left: space[4], right: space[4], flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  chip: { ...glass, flexDirection: "row", alignItems: "center", gap: space[2], paddingVertical: 6, paddingLeft: 6, paddingRight: space[4], borderRadius: radius.full },
  distance: { ...glass, position: "absolute", left: space[4], bottom: space[4], flexDirection: "row", alignItems: "center", gap: space[2], paddingVertical: space[2], paddingHorizontal: space[4], borderRadius: radius.full },
  placesBtn: { ...glass, position: "absolute", right: space[4], bottom: space[4], flexDirection: "row", alignItems: "center", gap: space[2], paddingVertical: space[2], paddingHorizontal: space[4], borderRadius: radius.full },
  placePin: { width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(10,9,14,0.85)", borderWidth: 1.5, borderColor: "#C8FF4D", alignItems: "center", justifyContent: "center" },
  placeEmoji: { fontSize: 15, lineHeight: 19 },
  pausedVeil: { backgroundColor: "rgba(10,9,14,0.45)", alignItems: "center", justifyContent: "center", padding: space[8] },
  veilText: { alignItems: "center", gap: space[1] },
  ping: { position: "absolute", top: 0, left: 0, width: 24, height: 24, borderRadius: 12, borderWidth: 2 },
  pinWrap: { width: 72, height: 76, alignItems: "center", justifyContent: "flex-start", paddingTop: 8 },
  pinBody: { alignItems: "center" },
  pinHalo: { position: "absolute", top: 4, width: 52, height: 52, borderRadius: 26 },
  haloOn: {},
  haloOff: { width: 44, height: 44, top: 8 },
  pinBorder: { borderRadius: 24, borderWidth: 3, borderColor: "#fff", backgroundColor: "#fff" },
  pinTail: { width: 10, height: 10, backgroundColor: "#fff", transform: [{ rotate: "45deg" }], marginTop: -6 },
});
