// A panel that rises from the bottom (alerts, how often). Close it by tapping outside, the
// close button, Android's back button, or by dragging it down.
//
// Motion (DESIGN.md, section 5, "Sheet"):
// - Grab it anywhere. The header drags it directly; the content scrolls as usual, and once it is
//   scrolled to the top, pulling further down hands the same finger over to the sheet, the way
//   system sheets work.
// - Interruptible: grabbing it mid-open or mid-close catches it where it is, with no jump.
// - Releasing decides with the throw, not only the distance: the sheet projects where your
//   flick would carry it (the deceleration the system uses for scrolling) and closes if that
//   lands past half its height. It then leaves, or springs back, at the speed you threw it.
// - Pulling up stretches it with an iOS-style rubber band that never passes 28 points.
// - Past the closing point the grabber bends into a down-chevron with a detent haptic, so you
//   know letting go will close it before you let go. Pull back and it straightens.
// - The content trails the panel a little on a softer spring (follow-through), so a fast open
//   or a flick settles in two layers instead of moving as one flat card.
// - Reduce Motion: no trailing content and no chevron bend; it still follows the finger.
import { BlurView } from "expo-blur";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withSpring,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { haptic, rubber, springs } from "../../lib/motion";
import { radius, space, useTheme } from "../../lib/theme";
import { IconButton } from "./IconButton";
import { Text } from "./Text";
import { ToastOutlet } from "./Toast";

/** Past this share of its height the grabber arms (chevron + haptic). */
const ARM_AT = 0.33;
/** Closes if the projected resting point is past this share of its height. */
const CLOSE_AT = 0.5;
/** UIScrollView's normal deceleration rate, used to project a throw. */
const DECELERATION = 0.998;
/** The most the sheet stretches upward. */
const STRETCH = 28;

/** Where a throw at `v` points per second comes to rest (Apple, "Designing Fluid Interfaces"). */
function project(v: number) {
  "worklet";
  return ((v / 1000) * DECELERATION) / (1 - DECELERATION);
}

const AScrollView = Animated.createAnimatedComponent(ScrollView);

/**
 * Something inside a sheet that needs every drag for itself (a map) sets this to 1 while a
 * finger is on it, so a downward drag moves the map instead of closing the sheet.
 */
const DragLock = createContext<SharedValue<number> | null>(null);
export const useSheetDragLock = () => useContext(DragLock);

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
  const reduced = useReducedMotion();
  const [mounted, setMounted] = useState(open);
  const y = useSharedValue(height); // 0 = fully open, negative = stretched up
  const panelH = useSharedValue(height * 0.6);
  const armed = useSharedValue(0); // 1 while letting go would close it
  const arm = useSharedValue(0); // the grabber's bend, sprung from `armed`
  const startY = useSharedValue(0);
  const scrollY = useSharedValue(0);
  const dragLock = useSharedValue(0);
  const touchY = useSharedValue(0);
  const closing = useSharedValue(0); // 1 once a close has started, so it isn't started twice

  const shut = (v = 0) => {
    "worklet";
    closing.value = 1;
    y.value = withSpring(height, { ...springs.gentle, velocity: v, overshootClamping: true }, (done) => {
      if (done) runOnJS(setMounted)(false);
    });
  };

  useEffect(() => {
    if (open) {
      setMounted(true);
      closing.value = 0;
      y.value = height;
      y.value = withSpring(0, springs.gentle);
      haptic.thud();
    } else if (mounted && !closing.value) {
      // A flick already started the close at the thrown speed; starting it again here would
      // restart it from rest.
      shut();
    }
    // Reacts to open/close only; the other values are read at that moment.
  }, [open]);

  // One set of drag handlers, shared by the header and the content.
  const begin = () => {
    "worklet";
    startY.value = y.value; // catch it where it is, mid-flight included
  };
  const follow = (translationY: number) => {
    "worklet";
    const raw = startY.value + translationY;
    y.value = raw >= 0 ? raw : rubber(raw, STRETCH, panelH.value);
    const past = y.value > panelH.value * ARM_AT ? 1 : 0;
    if (past !== armed.value) {
      armed.value = past;
      if (!reduced) arm.value = withSpring(past, springs.snappy);
      runOnJS(haptic.select)();
    }
  };
  const release = (velocityY: number) => {
    "worklet";
    armed.value = 0;
    arm.value = withSpring(0, springs.snappy);
    if (y.value + project(velocityY) > panelH.value * CLOSE_AT) {
      shut(velocityY);
      runOnJS(onClose)();
    } else {
      y.value = withSpring(0, { ...springs.snappy, velocity: velocityY });
    }
  };

  const headerDrag = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .onStart(begin)
    .onUpdate((e) => follow(e.translationY))
    .onEnd((e) => release(e.velocityY));

  // The content: it scrolls normally; at the top, a downward pull becomes a sheet drag.
  const native = Gesture.Native();
  const contentDrag = Gesture.Pan()
    .manualActivation(true)
    .onTouchesDown((e) => {
      touchY.value = e.allTouches[0]?.absoluteY ?? 0;
    })
    .onTouchesMove((e, state) => {
      const t = e.allTouches[0];
      if (!t) return;
      if (dragLock.value) return state.fail();
      const dy = t.absoluteY - touchY.value;
      if (scrollY.value <= 0 && dy > 6) state.activate();
      else if (Math.abs(dy) > 6) state.fail();
    })
    .onStart(begin)
    .onUpdate((e) => follow(Math.max(0, e.translationY)))
    .onEnd((e) => release(e.velocityY))
    .simultaneousWithExternalGesture(native);

  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  // Follow-through: the content chases the panel on a softer spring.
  const trail = useDerivedValue(() => (reduced ? y.value : withSpring(y.value, { damping: 18, stiffness: 210, mass: 1 })));

  const backdrop = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, panelH.value], [1, 0], Extrapolation.CLAMP) }));
  const panel = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const body = useAnimatedStyle(() => ({
    transform: [{ translateY: interpolate(trail.value - y.value, [-120, 0, 240], [-10, 0, 22], Extrapolation.CLAMP) }],
  }));
  const grabber = useAnimatedStyle(() => ({ opacity: interpolate(Math.max(0, y.value), [0, 120], [0.6, 1], Extrapolation.CLAMP) }));
  // The grabber is two halves meeting in the middle; armed, they bend down into a chevron.
  const left = useAnimatedStyle(() => ({
    width: interpolate(Math.max(0, y.value), [0, 120], [24, 32], Extrapolation.CLAMP),
    transformOrigin: "100% 50%",
    transform: [{ rotate: `${17 * arm.value}deg` }],
  }));
  const right = useAnimatedStyle(() => ({
    width: interpolate(Math.max(0, y.value), [0, 120], [24, 32], Extrapolation.CLAMP),
    transformOrigin: "0% 50%",
    transform: [{ rotate: `${-17 * arm.value}deg` }],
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
          <GestureDetector gesture={headerDrag}>
            <View style={styles.handleArea} accessibilityHint="Drag down to close">
              <Animated.View style={[styles.grabber, grabber]}>
                <Animated.View style={[styles.half, styles.halfLeft, { backgroundColor: c.borderStrong }, left]} />
                <Animated.View style={[styles.half, { backgroundColor: c.borderStrong }, right]} />
              </Animated.View>
              <View style={styles.header}>
                <Text variant="xl" weight="heavy" accessibilityRole="header" style={styles.title}>
                  {title}
                </Text>
                {headerAction}
                <IconButton icon="x" label="Close" size={38} onPress={onClose} />
              </View>
            </View>
          </GestureDetector>
          <GestureDetector gesture={contentDrag}>
            <Animated.View style={[styles.shrink, body]}>
              <GestureDetector gesture={native}>
                <AScrollView
                  onScroll={onScroll}
                  scrollEventThrottle={16}
                  bounces={false}
                  overScrollMode="never"
                  contentContainerStyle={styles.body}
                  showsVerticalScrollIndicator={false}
                >
                  <DragLock.Provider value={dragLock}>{children}</DragLock.Provider>
                </AScrollView>
              </GestureDetector>
            </Animated.View>
          </GestureDetector>
        </Animated.View>
        {/* Toasts (an action's error, a new alert) show above the sheet, not hidden behind it. */}
        {mounted && <ToastOutlet />}
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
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
  grabber: { alignSelf: "center", flexDirection: "row", marginTop: space[2] },
  // The halves overlap by one cap so the bar reads as one piece at rest.
  half: { height: 5, borderRadius: 2.5 },
  halfLeft: { marginRight: -5 },
  header: { flexDirection: "row", alignItems: "center", gap: space[2], paddingLeft: space[6], paddingRight: space[4], paddingTop: space[3], paddingBottom: space[1] },
  title: { flex: 1 },
  body: { paddingHorizontal: space[5], paddingTop: space[3], paddingBottom: space[2], gap: space[5] },
});
