// Text filled with a gradient. Used for one or two words at a time, never for paragraphs.
import MaskedViewBase from "@react-native-masked-view/masked-view";
import { LinearGradient } from "expo-linear-gradient";
import type { ComponentType, ReactElement, ReactNode } from "react";
import { View } from "react-native";
import { BRAND_GRADIENT } from "../../lib/theme";
import { Text, type KTextProps } from "./Text";

// The library's class type predates React 19's JSX types; this is the same component.
const MaskedView = MaskedViewBase as unknown as ComponentType<{ maskElement: ReactElement; children: ReactNode; accessible?: boolean; accessibilityLabel?: string }>;

export function GradientText({ colors = BRAND_GRADIENT, children, ...text }: KTextProps & { colors?: readonly [string, string, ...string[]]; children: string }) {
  return (
    <MaskedView accessible accessibilityLabel={children} maskElement={<Text {...text}>{children}</Text>}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}>
        {/* Invisible copy of the text gives the gradient its exact size. */}
        <View style={{ opacity: 0 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <Text {...text}>{children}</Text>
        </View>
      </LinearGradient>
    </MaskedView>
  );
}
