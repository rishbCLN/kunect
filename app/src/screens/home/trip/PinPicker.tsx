// Drop a pin: the map moves under a pin that stays in the middle, the way ride apps pick a
// pickup point. While the map moves, the pin lifts off it (its shadow shrinks and spreads on the
// ground below); when the map settles, the pin drops onto the spot with a bounce, a ripple runs
// out from where it landed, and a light haptic says it's set. Reduce Motion: it just stays put.
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import MapView, { type Region } from "react-native-maps";
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { Text } from "../../../components/ui/Text";
import { ease, haptic, springs } from "../../../lib/motion";
import { c, radius, space } from "../../../lib/theme";
import { useSheetDragLock } from "../../../components/ui/Sheet";
import { DARK_MAP } from "../MapCard";

export function PinPicker({ start, onPick }: { start: { lat: number; lng: number }; onPick: (spot: { lat: number; lng: number }) => void }) {
  const reduced = useReducedMotion();
  const lift = useSharedValue(0);
  const ripple = useSharedValue(1);
  const moving = useRef(false);
  const [hint, setHint] = useState(true);
  const lock = useSheetDragLock();

  useEffect(() => {
    onPick(start);
    // Only the first spot; after that the map reports where the pin lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onMove = () => {
    if (moving.current) return;
    moving.current = true;
    setHint(false);
    if (!reduced) lift.value = withSpring(1, springs.snappy);
  };
  const onSettle = (r: Region) => {
    if (!moving.current) return;
    moving.current = false;
    onPick({ lat: r.latitude, lng: r.longitude });
    haptic.tap();
    if (reduced) return;
    lift.value = withSpring(0, springs.bouncy);
    ripple.value = withSequence(withTiming(0, { duration: 0 }), withTiming(1, { duration: 700, easing: ease.decelerate }));
  };

  const pin = useAnimatedStyle(() => ({ transform: [{ translateY: -lift.value * 16 }, { scale: 1 + lift.value * 0.06 }] }));
  const shadow = useAnimatedStyle(() => ({ opacity: interpolate(lift.value, [0, 1], [0.55, 0.25]), transform: [{ scaleX: interpolate(lift.value, [0, 1], [1, 0.6]) }] }));
  const ring = useAnimatedStyle(() => ({ opacity: 0.6 * (1 - ripple.value), transform: [{ scale: 0.3 + ripple.value * 1.7 }] }));

  return (
    <View
      style={styles.wrap}
      onTouchStart={() => lock && (lock.value = 1)}
      onTouchEnd={() => lock && (lock.value = 0)}
      onTouchCancel={() => lock && (lock.value = 0)}
    >
      <MapView
        style={StyleSheet.absoluteFill}
        initialRegion={{ latitude: start.lat, longitude: start.lng, latitudeDelta: 0.02, longitudeDelta: 0.02 }}
        onPanDrag={onMove}
        onRegionChange={onMove}
        onRegionChangeComplete={onSettle}
        userInterfaceStyle="dark"
        customMapStyle={DARK_MAP}
        showsUserLocation
        showsPointsOfInterests={false}
        toolbarEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
      />
      <View pointerEvents="none" style={styles.center}>
        <Animated.View style={[styles.ripple, ring]} />
        <Animated.View style={[styles.shadow, shadow]} />
        <Animated.View style={[styles.pin, pin]}>
          <View style={styles.head}>
            <Text style={styles.emoji}>📍</Text>
          </View>
          <View style={styles.stem} />
        </Animated.View>
      </View>
      {hint && (
        <View pointerEvents="none" style={styles.hint}>
          <Text variant="xs" weight="bold">
            Move the map to place the pin
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { height: 200, borderRadius: radius.lg, overflow: "hidden", backgroundColor: c.surface2 },
  center: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  // The pin's tip sits on the map's centre: the head and stem stand above it.
  pin: { position: "absolute", alignItems: "center", bottom: "50%" },
  head: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: c.brand },
  emoji: { fontSize: 20, lineHeight: 24 },
  stem: { width: 3, height: 12, borderRadius: 2, backgroundColor: "#FFFFFF" },
  shadow: { position: "absolute", width: 18, height: 6, borderRadius: 3, backgroundColor: "#000000" },
  ripple: { position: "absolute", width: 70, height: 70, borderRadius: 35, borderWidth: 2, borderColor: c.brand },
  hint: { position: "absolute", top: space[3], alignSelf: "center", backgroundColor: c.overlay, paddingHorizontal: space[3], paddingVertical: space[1], borderRadius: radius.full },
});
