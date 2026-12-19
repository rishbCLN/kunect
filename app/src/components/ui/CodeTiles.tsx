// Your invite code as a row of candy-colored tiles, each popping in and sitting at its own
// slight angle, like letters cut out and stuck down.
import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { enter } from "../../lib/motion";
import { radius, space, VIBE, VIBE_ORDER } from "../../lib/theme";
import { Text } from "./Text";

const TILT = [-6, 4, -3, 6, -5, 3];

export function CodeTiles({ code }: { code: string }) {
  return (
    <View style={styles.row} accessible accessibilityLabel={`Your invite code: ${code.split("").join(" ")}`}>
      {code.split("").map((ch, i) => {
        const v = VIBE[VIBE_ORDER[i % VIBE_ORDER.length]];
        return (
          <Animated.View key={i} entering={enter.pop(i, 80)} style={styles.slot}>
            <View style={[styles.tile, { transform: [{ rotate: `${TILT[i % TILT.length]}deg` }] }]}>
              <LinearGradient colors={[v.from, v.to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.round]} />
              <Text mono style={[styles.char, { color: v.ink }]}>
                {ch}
              </Text>
            </View>
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: space[2], justifyContent: "center" },
  slot: { flex: 1, maxWidth: 54 },
  tile: {
    aspectRatio: 0.82,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.4,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  round: { borderRadius: radius.md },
  char: { fontSize: 26, lineHeight: 32 },
});
