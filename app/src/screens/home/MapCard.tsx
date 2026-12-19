// Where you both were at the last share, on a dark map. Never live: it changes only when a
// share arrives. Pins are your avatars, so you can tell who is who at a glance.
import { BlurView } from "expo-blur";
import { useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import MapView, { Circle, Marker } from "react-native-maps";
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from "react-native-reanimated";
import { ease, springs } from "../../lib/motion";
import { Avatar } from "../../components/ui/Avatar";
import { IconButton } from "../../components/ui/IconButton";
import { Text } from "../../components/ui/Text";
import { distanceMeters, formatDistance, timeAgo } from "../../lib/format";
import { c, firstName, radius, space, VIBE, vibeOf } from "../../lib/theme";
import type { ConnectionView, Persona, SharedLocation } from "../../lib/types";

interface Point {
  key: "me" | "partner";
  person: Persona;
  loc: SharedLocation;
}

/** Google Maps (Android) dark style; Apple Maps on iPhone follows `userInterfaceStyle`. */
const DARK_MAP = [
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

export function MapCard({ connection, me, myLatest, partnerLatest, now }: { connection: ConnectionView; me: Persona; myLatest: SharedLocation | null; partnerLatest: SharedLocation | null; now: number }) {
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
          onMapReady={fit}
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
          <Animated.View key={partnerLatest.createdAt} entering={FadeIn.duration(300)} exiting={FadeOut.duration(150)} style={styles.chip}>
            <Avatar person={partner} size={24} />
            <Text variant="sm" weight="semibold">
              {firstName(partner.name)}
            </Text>
            <Text variant="sm" tone="secondary">
              {timeAgo(partnerLatest.createdAt, now)}
            </Text>
          </Animated.View>
        ) : (
          <View />
        )}
        {points.length > 0 && <IconButton icon="crosshair" label="Show both on the map" tone="dark" onPress={fit} />}
      </View>

      {distance && !connection.paused && (
        <View style={styles.distance} pointerEvents="none">
          <Text variant="sm">📍</Text>
          <Text variant="sm" weight="bold">
            {distance} apart
          </Text>
        </View>
      )}

      {connection.paused && (
        <Animated.View entering={FadeIn} exiting={FadeOut} style={StyleSheet.absoluteFill} pointerEvents="none">
          <BlurView intensity={28} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, styles.pausedVeil]}>
            <Text style={styles.emptyEmoji}>🙈</Text>
            <Text variant="lg" weight="bold" align="center">
              Hidden for both of you
            </Text>
            <Text variant="sm" tone="secondary" align="center">
              No one's spot shows while sharing is paused.
            </Text>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const glass = { backgroundColor: "rgba(10,9,14,0.72)", borderColor: c.borderStrong, borderWidth: StyleSheet.hairlineWidth } as const;

const styles = StyleSheet.create({
  card: { height: 360, borderRadius: radius.xxl, overflow: "hidden", backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: space[2], padding: space[8] },
  emptyEmoji: { fontSize: 44, lineHeight: 52 },
  overlay: { position: "absolute", top: space[4], left: space[4], right: space[4], flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  chip: { ...glass, flexDirection: "row", alignItems: "center", gap: space[2], paddingVertical: 6, paddingLeft: 6, paddingRight: space[4], borderRadius: radius.full },
  distance: { ...glass, position: "absolute", left: space[4], bottom: space[4], flexDirection: "row", alignItems: "center", gap: space[2], paddingVertical: space[2], paddingHorizontal: space[4], borderRadius: radius.full },
  pausedVeil: { backgroundColor: "rgba(10,9,14,0.45)", alignItems: "center", justifyContent: "center", gap: space[1], padding: space[8] },
  pinWrap: { width: 72, height: 76, alignItems: "center", justifyContent: "flex-start", paddingTop: 8 },
  pinBody: { alignItems: "center" },
  pinHalo: { position: "absolute", top: 4, width: 52, height: 52, borderRadius: 26 },
  haloOn: {},
  haloOff: { width: 44, height: 44, top: 8 },
  pinBorder: { borderRadius: 24, borderWidth: 3, borderColor: "#fff", backgroundColor: "#fff" },
  pinTail: { width: 10, height: 10, backgroundColor: "#fff", transform: [{ rotate: "45deg" }], marginTop: -6 },
});
