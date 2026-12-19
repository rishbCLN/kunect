// Every tappable surface squashes a little under the finger and springs back.
import type { ReactNode } from "react";
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { springs } from "../../lib/motion";

const APressable = Animated.createAnimatedComponent(Pressable);

export interface PressableScaleProps extends Omit<PressableProps, "style" | "children"> {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** How far it shrinks: 0.96 for buttons, 0.9 for small icons. */
  scaleTo?: number;
  /** A slight tilt while pressed, for sticker-like things. */
  tilt?: number;
}

export function PressableScale({ style, children, scaleTo = 0.96, tilt = 0, onPressIn, onPressOut, disabled, ...rest }: PressableScaleProps) {
  const p = useSharedValue(0);
  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - (1 - scaleTo) * p.value }, { rotate: `${tilt * p.value}deg` }],
  }));
  return (
    <APressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => {
        p.value = withSpring(1, springs.press);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        p.value = withSpring(0, springs.release);
        onPressOut?.(e);
      }}
      style={[style, animated]}
    >
      {children}
    </APressable>
  );
}
