// Every tappable surface that isn't a Button: cards, rows, bubbles, swatches, round buttons.
// It gets the same press physics as Button (usePressPhysics): the press starts on the frame the
// finger lands, the surface tips toward the finger and can be pulled, and it lets go with a
// detent when you drag off it. Pass `light` to give it the touch light too (it needs a
// borderRadius in `style` so the light is clipped to the shape).
import type { ReactNode } from "react";
import { Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { press } from "../../lib/motion";
import { TouchLight } from "../motion/TouchLight";
import { usePressPhysics } from "../motion/usePressPhysics";

const APressable = Animated.createAnimatedComponent(Pressable);

export interface PressableScaleProps extends Omit<PressableProps, "style" | "children"> {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** How far it sinks: 0.965 for buttons, about 0.9 for small round icons. */
  scaleTo?: number;
  /** A flat turn (degrees) while pressed, for sticker-like cards. */
  tilt?: number;
  /** Tip toward the finger in 3D (default on). */
  tip?: boolean;
  /** The touch light, as a colour and a strength (0 to 1). */
  light?: { color?: string; strength?: number };
}

export function PressableScale({ style, children, scaleTo = press.scale, tilt = 0, tip = true, light, disabled, onLayout, ...rest }: PressableScaleProps) {
  const physics = usePressPhysics({ enabled: !disabled, scaleTo, tilt: tip, twist: tilt });
  const r = light ? StyleSheet.flatten(style)?.borderRadius : undefined;
  return (
    <GestureDetector gesture={physics.gesture}>
      <APressable
        {...rest}
        disabled={disabled}
        onLayout={(e) => {
          physics.onLayout(e);
          onLayout?.(e);
        }}
        style={[style, physics.surface]}
      >
        {light && (
          <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip, { borderRadius: typeof r === "number" ? r : 0 }]}>
            <TouchLight style={physics.light} color={light.color} strength={light.strength} />
          </Animated.View>
        )}
        {children}
      </APressable>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({ clip: { overflow: "hidden" } });
