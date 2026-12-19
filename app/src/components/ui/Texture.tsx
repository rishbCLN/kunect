// Surface details that make flat colors feel physical: film grain and soft glowing "auras".
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";

const GRAIN = require("../../../assets/grain.png");

/** Fine film grain over whatever is behind it. Purely decorative. */
export function Grain({ opacity = 0.5, style }: { opacity?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View
      pointerEvents="none"
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
      style={[StyleSheet.absoluteFill, styles.layer, { opacity }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Image source={GRAIN} resizeMode="repeat" style={styles.fill} />
    </View>
  );
}

export interface Blob {
  /** Centre, as fractions of the area (0 to 1). */
  x: number;
  y: number;
  /** Radius as a fraction of the area's larger side. */
  r: number;
  color: string;
  opacity?: number;
}

let auraCount = 0;

/** Soft colored light spilling across an area: layered radial glows. */
export function Aura({ blobs, style }: { blobs: Blob[]; style?: StyleProp<ViewStyle> }) {
  const id = `aura${(auraCount = (auraCount + 1) % 1e6)}`;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          {blobs.map((b, i) => (
            <RadialGradient key={i} id={`${id}-${i}`} cx={b.x * 100} cy={b.y * 100} r={b.r * 100} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={b.color} stopOpacity={b.opacity ?? 0.9} />
              <Stop offset="0.55" stopColor={b.color} stopOpacity={(b.opacity ?? 0.9) * 0.3} />
              <Stop offset="1" stopColor={b.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {blobs.map((_, i) => (
          <Rect key={i} x="0" y="0" width="100" height="100" fill={`url(#${id}-${i})`} />
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: "100%", height: "100%" },
  // Its own compositing layer: animations nearby never force the grain to be redrawn.
  layer: { willChange: "transform" } as object,
});
