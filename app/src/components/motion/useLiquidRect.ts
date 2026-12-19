// A highlight that travels between options like a drop of liquid (see `liquid` in lib/motion):
// the edges in front of the move are stiff, the edges behind are loose, so it stretches toward
// its target, in both directions when it changes row, and settles there. The first placement
// is instant, and with Reduce Motion every move is.
import { useEffect } from "react";
import type { LayoutRectangle } from "react-native";
import { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { liquid } from "../../lib/motion";

export function useLiquidRect(target: LayoutRectangle | null | undefined, pad = 0) {
  const reduced = useReducedMotion();
  const l = useSharedValue(0);
  const t = useSharedValue(0);
  const r = useSharedValue(0);
  const b = useSharedValue(0);
  const seen = useSharedValue(0);

  useEffect(() => {
    if (!target) return;
    const L = target.x - pad;
    const T = target.y - pad;
    const R = target.x + target.width + pad;
    const B = target.y + target.height + pad;
    if (!seen.value || reduced) {
      l.value = L;
      t.value = T;
      r.value = R;
      b.value = B;
      seen.value = 1;
      return;
    }
    const right = L > l.value;
    const down = T > t.value;
    l.value = withSpring(L, right ? liquid.trail : liquid.lead);
    r.value = withSpring(R, right ? liquid.lead : liquid.trail);
    t.value = withSpring(T, down ? liquid.trail : liquid.lead);
    b.value = withSpring(B, down ? liquid.lead : liquid.trail);
  }, [target?.x, target?.y, target?.width, target?.height, pad, reduced]);

  const style = useAnimatedStyle(() => ({ left: l.value, top: t.value, width: r.value - l.value, height: b.value - t.value, opacity: seen.value }));
  return { style, left: l, top: t };
}
