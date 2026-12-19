// A panel that rises from the bottom (alerts, how often). Close it by tapping outside, the
// close button, Android's back button, or by dragging it down: it follows your finger, the
// backdrop lightens as it goes, and a quick flick or a drag past a third of its height
// closes it. Dragging up resists like a rubber band.
import { BlurView } from "expo-blur";
import { useEffect, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { dur, ease, haptic, springs } from "../../lib/motion";
import { radius, space, useTheme } from "../../lib/theme";
import { IconButton } from "./IconButton";
import { Text } from "./Text";

/** Past this share of its height, letting go closes the sheet. */
const CLOSE_AT = 0.33;
/** A flick faster than this (points per second) closes it whatever the distance. */
const FLICK = 900;

export function Sheet({
  open,
  onClose,
  title,
  headerAction,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  headerAction?: ReactNode;
  children: ReactNode;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(open);
  const y = useSharedValue(height); // 0 = fully open
  const panelH = useSharedValue(height * 0.6);
  const armed = useSharedValue(0); // 1 once a drag has passed the close point (for the haptic)

  useEffect(() => {
    if (open) {
      setMounted(true);
      y.value = height;
      y.value = withSpring(0, springs.gentle);
      haptic.thud();
    } else if (mounted) {
      y.value = withTiming(height, { duration: dur.slow, easing: ease.accelerate }, (done) => {
        if (done) runOnJS(setMounted)(false);
      });
    }
    // Reacts to open/close only; the other values are read at that moment.
  }, [open]);

  const drag = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .onUpdate((e) => {
      // Down follows the finger; up resists more the further you pull.
      y.value = e.translationY >= 0 ? e.translationY : -Math.sqrt(-e.translationY) * 4;
      const past = y.value > panelH.value * CLOSE_AT ? 1 : 0;
      if (past !== armed.value) {
        armed.value = past;
        runOnJS(haptic.select)();
      }
    })
    .onEnd((e) => {
      armed.value = 0;
      if (y.value > panelH.value * CLOSE_AT || e.velocityY > FLICK) {
        // Keep the flick's speed: the sheet leaves at the pace you threw it.
        y.value = withSpring(height, { ...springs.gentle, velocity: e.velocityY, overshootClamping: true });
        runOnJS(onClose)();
      } else {
        y.value = withSpring(0, { ...springs.snappy, velocity: e.velocityY });
      }
    });

  // The backdrop follows the sheet: fully dim when open, clear as it leaves.
  const backdrop = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, panelH.value], [1, 0], Extrapolation.CLAMP) }));
  const panel = useAnimatedStyle(() => ({
    transform: [{ translateY: y.value }, { scale: interpolate(y.value, [-60, 0], [1.02, 1], Extrapolation.CLAMP) }],
  }));
  const grabber = useAnimatedStyle(() => ({
    width: interpolate(y.value, [0, 120], [44, 64], Extrapolation.CLAMP),
    opacity: interpolate(y.value, [0, 120], [0.6, 1], Extrapolation.CLAMP),
  }));

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {/* A modal is its own window on Android, so gestures need their own root here. */}
      <GestureHandlerRootView style={styles.flex}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay }, backdrop]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        </Animated.View>
        <Animated.View
          accessibilityViewIsModal
          onLayout={(e) => (panelH.value = e.nativeEvent.layout.height)}
          style={[styles.panel, { backgroundColor: "rgba(23,21,30,0.92)", borderColor: c.borderStrong, maxHeight: height * 0.9, paddingBottom: insets.bottom + space[4] }, panel]}
        >
          <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
          <GestureDetector gesture={drag}>
            <View style={styles.handleArea} accessibilityHint="Drag down to close">
              <Animated.View style={[styles.grabber, { backgroundColor: c.borderStrong }, grabber]} />
              <View style={styles.header}>
                <Text variant="xl" weight="heavy" accessibilityRole="header" style={styles.title}>
                  {title}
                </Text>
                {headerAction}
                <IconButton icon="x" label="Close" size={38} onPress={onClose} />
              </View>
            </View>
          </GestureDetector>
          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  panel: {
    position: "absolute",
    left: space[2],
    right: space[2],
    bottom: space[2],
    borderRadius: radius.xxl,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  handleArea: { paddingBottom: space[1] },
  grabber: { alignSelf: "center", height: 5, borderRadius: 3, marginTop: space[2] },
  header: { flexDirection: "row", alignItems: "center", gap: space[2], paddingLeft: space[6], paddingRight: space[4], paddingTop: space[3], paddingBottom: space[1] },
  title: { flex: 1 },
  body: { paddingHorizontal: space[5], paddingTop: space[3], paddingBottom: space[2], gap: space[5] },
});
