// "For each other": the things you can do for your partner from home, as a row of tiles. Each
// tile says in its second line what pressing it will do right now (or why it can't), so nothing
// surprises either of you. A tile can also be held (SOS), with a ring that fills while you hold.
import { useEffect, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { PressableScale } from "../../components/ui/PressableScale";
import { SectionTitle } from "../../components/ui/Pieces";
import { Text } from "../../components/ui/Text";
import { enter, haptic } from "../../lib/motion";
import { c, radius, space } from "../../lib/theme";

export interface ActionTile {
  key: string;
  emoji: string;
  title: string;
  sub: string;
  /** "active": something is going on right now (ringing, a trip); it breathes. */
  tone?: "plain" | "active" | "danger" | "off";
  onPress?: () => void;
  /** Hold to fire, for things that mustn't go off by a brush of the thumb. */
  hold?: { ms: number; onDone: () => void };
  label: string;
}

export function ActionsRow({ tiles, aside }: { tiles: ActionTile[]; aside?: string }) {
  return (
    <View style={styles.section}>
      <SectionTitle title="For each other" aside={aside} />
      <View style={styles.grid}>
        {tiles.map((t, i) => (
          <Animated.View key={t.key} entering={enter.pop(i)} style={styles.cell}>
            {t.hold ? <HoldTile tile={t} /> : <PressTile tile={t} />}
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

function Body({ tile, extra }: { tile: ActionTile; extra?: ReactNode }) {
  const reduced = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (tile.tone === "active" && !reduced) pulse.value = withRepeat(withSequence(withTiming(1.12, { duration: 520 }), withTiming(1, { duration: 520 })), -1);
    else {
      cancelAnimation(pulse);
      pulse.value = withTiming(1);
    }
  }, [tile.tone, reduced, pulse]);
  const emoji = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));
  return (
    <View style={[styles.tile, tile.tone === "active" && styles.active, tile.tone === "danger" && styles.danger, tile.tone === "off" && styles.off]}>
      {extra}
      <Animated.Text style={[styles.emoji, emoji]}>{tile.emoji}</Animated.Text>
      <Text variant="sm" weight="bold" numberOfLines={1}>
        {tile.title}
      </Text>
      <Text variant="xs" tone={tile.tone === "active" ? "lime" : tile.tone === "danger" ? "danger" : "muted"} numberOfLines={2} align="center">
        {tile.sub}
      </Text>
    </View>
  );
}

function PressTile({ tile }: { tile: ActionTile }) {
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={tile.label} onPress={tile.onPress} tilt={1}>
      <Body tile={tile} />
    </PressableScale>
  );
}

/** A ring draws around the tile while you hold; letting go early cancels with no harm done. */
function HoldTile({ tile }: { tile: ActionTile }) {
  const fill = useSharedValue(0);
  const ms = tile.hold!.ms;
  const done = () => {
    haptic.error();
    tile.hold!.onDone();
  };
  const press = Gesture.LongPress()
    .minDuration(ms)
    .maxDistance(30)
    .onBegin(() => {
      fill.value = withTiming(1, { duration: ms, easing: Easing.linear });
      runOnJS(haptic.firm)();
    })
    .onStart(() => {
      runOnJS(done)();
    })
    .onFinalize(() => {
      fill.value = withTiming(0, { duration: 200 });
    });
  const bar = useAnimatedStyle(() => ({ transform: [{ scaleY: fill.value }] }));
  return (
    <GestureDetector gesture={press}>
      <View accessible accessibilityRole="button" accessibilityLabel={tile.label} accessibilityHint={`Hold for ${ms / 1000} seconds`} accessibilityActions={[{ name: "activate" }]} onAccessibilityAction={() => tile.hold!.onDone()}>
        <Body tile={tile} extra={<Animated.View pointerEvents="none" style={[styles.holdFill, bar]} />} />
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  section: { gap: space[3] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  cell: { flexBasis: "47%", flexGrow: 1 },
  tile: { minHeight: 112, borderRadius: radius.xl, backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, alignItems: "center", justifyContent: "center", padding: space[3], gap: 2, overflow: "hidden" },
  active: { borderColor: c.lime, backgroundColor: "#16190F" },
  danger: { borderColor: "rgba(255,97,102,0.5)", backgroundColor: "#1C1013" },
  off: { opacity: 0.55 },
  emoji: { fontSize: 30, lineHeight: 38 },
  holdFill: { position: "absolute", left: 0, right: 0, bottom: 0, top: 0, backgroundColor: "rgba(255,97,102,0.28)", transformOrigin: "bottom" },
});
