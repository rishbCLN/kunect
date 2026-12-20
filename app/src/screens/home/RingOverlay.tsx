// When your partner rings your phone: a chime on loop (through the silent switch while Kunect is
// open), a vibration pattern, and the whole screen saying who is ringing, with one big
// "Found it". Rings of light pulse out from their avatar in time with the chime. It stops on
// Found it, when they cancel, or after a minute.
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from "expo-audio";
import { useEffect, useRef } from "react";
import { StyleSheet, Vibration, View } from "react-native";
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "../../components/ui/Avatar";
import { Button } from "../../components/ui/Button";
import { Text } from "../../components/ui/Text";
import { Aura, Grain } from "../../components/ui/Texture";
import { c, firstName, space, VIBE, vibeOf } from "../../lib/theme";
import type { Persona } from "../../lib/types";

const CHIME = require("../../../assets/sounds/ring.wav");

function Wave({ t, delay, color }: { t: SharedValue<number>; delay: number; color: string }) {
  const style = useAnimatedStyle(() => {
    const p = (t.value + delay) % 1;
    return { opacity: 0.55 * (1 - p), transform: [{ scale: 1 + p * 2.6 }] };
  });
  return <Animated.View pointerEvents="none" style={[styles.wave, { borderColor: color }, style]} />;
}

export function RingOverlay({ partner, until, busy, onFound }: { partner: Persona; until: string; busy: boolean; onFound: () => void }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const v = VIBE[vibeOf(partner)];
  const t = useSharedValue(0);
  const shake = useSharedValue(0);
  const player = useRef<AudioPlayer | null>(null);

  useEffect(() => {
    let stopped = false;
    (async () => {
      try {
        await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: "duckOthers" });
        if (stopped) return;
        const p = createAudioPlayer(CHIME);
        p.loop = true;
        p.volume = 1;
        p.play();
        player.current = p;
      } catch {
        // No sound: the vibration and the screen still ring.
      }
    })();
    Vibration.vibrate([0, 600, 300, 600, 900], true);
    const end = setTimeout(() => {
      player.current?.pause();
      Vibration.cancel();
    }, Math.max(0, new Date(until).getTime() - Date.now()));
    return () => {
      stopped = true;
      clearTimeout(end);
      Vibration.cancel();
      player.current?.remove();
      player.current = null;
      setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers" }).catch(() => {});
    };
  }, [until]);

  useEffect(() => {
    if (reduced) return;
    t.value = withRepeat(withTiming(1, { duration: 2400, easing: Easing.out(Easing.quad) }), -1, false);
    // The avatar rattles with each chime, like a phone buzzing on a table.
    shake.value = withRepeat(
      withSequence(
        ...[1, -1, 1, -1, 0].map((x) => withTiming(x, { duration: 55 })),
        withDelay(2125, withTiming(0, { duration: 0 })),
      ),
      -1,
    );
  }, [reduced, t, shake]);
  const rattle = useAnimatedStyle(() => ({ transform: [{ rotate: `${shake.value * 7}deg` }, { translateX: shake.value * 2 }] }));

  return (
    <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(220)} style={[StyleSheet.absoluteFill, styles.root]} accessibilityViewIsModal>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "#0B0812" }]} />
      <Aura
        blobs={[
          { x: 0.5, y: 0.38, r: 0.8, color: v.to, opacity: 0.55 },
          { x: 0.1, y: 0.95, r: 0.6, color: c.brand, opacity: 0.35 },
        ]}
      />
      <Grain opacity={0.6} />
      <View style={[styles.center, { paddingTop: insets.top + space[10] }]}>
        <View style={styles.stage}>
          {[0, 0.33, 0.66].map((d) => (
            <Wave key={d} t={t} delay={d} color={v.from} />
          ))}
          <Animated.View style={rattle}>
            <Avatar person={partner} size={132} ring="live" />
          </Animated.View>
        </View>
        <Text variant="md" weight="semibold" tone="secondary" align="center">
          🔔 ringing your phone
        </Text>
        <Text serif align="center" style={styles.title} accessibilityRole="header">
          {`${firstName(partner.name)} is looking for you`}
        </Text>
        <Text variant="sm" tone="secondary" align="center" style={styles.lead}>
          They rang so you can find your phone. Nothing about where you are was sent.
        </Text>
      </View>
      <View style={[styles.bottom, { paddingBottom: insets.bottom + space[6] }]}>
        <Button variant="lime" size="lg" emoji="🙌" block loading={busy} onPress={onFound}>
          Found it
        </Button>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { zIndex: 50, elevation: 50 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: space[8], gap: space[2] },
  stage: { width: 260, height: 260, alignItems: "center", justifyContent: "center", marginBottom: space[6] },
  wave: { position: "absolute", width: 132, height: 132, borderRadius: 66, borderWidth: 2 },
  title: { fontSize: 44, lineHeight: 48, letterSpacing: -1, color: "#fff" },
  lead: { marginTop: space[2] },
  bottom: { paddingHorizontal: space[6] },
});
