// Everything that happened, for both of you: requests, pauses, disconnects, quiet partners.
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withDelay, withSpring } from "react-native-reanimated";
import { Float } from "../components/motion/Float";
import { enter, layout, springs } from "../lib/motion";
import { Button } from "../components/ui/Button";
import { Sheet } from "../components/ui/Sheet";
import { Text } from "../components/ui/Text";
import { formatDateTime, timeAgo } from "../lib/format";
import { MOMENT } from "../lib/moments";
import { radius, space, useTheme } from "../lib/theme";
import type { AlertItem } from "../lib/types";

export function AlertsSheet({
  open,
  onClose,
  alerts,
  unreadCount,
  now,
  onMarkRead,
}: {
  open: boolean;
  onClose: () => void;
  alerts: AlertItem[];
  unreadCount: number;
  now: number;
  /** Marks read every alert up to `upTo` (the newest one on screen). */
  onMarkRead: (upTo?: string) => void;
}) {
  const { c } = useTheme();
  // Alerts that were unread when the sheet opened stay highlighted until it closes, or until
  // you press "Mark all read", which clears them with a cascade down the list.
  const [highlighted, setHighlighted] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!open) return;
    setHighlighted(new Set(alerts.filter((a) => !a.read).map((a) => a.id)));
    // Only what is on screen: an alert that lands while the sheet opens stays unread.
    if (unreadCount > 0) onMarkRead(alerts[0]?.createdAt);
    // Runs once each time the sheet opens; the other values are read at that moment.
  }, [open]);
  const markAll = () => {
    setHighlighted(new Set());
    onMarkRead(alerts[0]?.createdAt);
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Alerts"
      headerAction={unreadCount > 0 || highlighted.size > 0 ? <Button size="sm" variant="glass" onPress={markAll}>Mark all read</Button> : undefined}
    >
      {alerts.length === 0 ? (
        <View style={styles.empty}>
          <Float seed={2} amount={5} sway={6}>
            <Text style={styles.emptyEmoji}>🌙</Text>
          </Float>
          <Text variant="lg" weight="bold">
            all quiet
          </Text>
          <Text variant="sm" tone="muted" align="center">
            You'll see requests, pauses and disconnects here, for both of you.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {alerts.map((a, i) => (
            <Row key={a.id} alert={a} index={i} unread={!a.read || highlighted.has(a.id)} now={now} />
          ))}
        </View>
      )}
    </Sheet>
  );
}

/**
 * One alert. Rows rise in as a cascade when the sheet opens, and each emoji tile pops onto its
 * row a beat after the row lands. A new alert arriving while the sheet is open drops in at the
 * top and the rest glide down to make room. Being read isn't a hard switch: the pink dot shrinks
 * away and the row's highlight dims, one row after another down the list.
 */
function Row({ alert: a, index, unread, now }: { alert: AlertItem; index: number; unread: boolean; now: number }) {
  const { c } = useTheme();
  const kind = MOMENT[a.type] ?? MOMENT.request_cancelled;
  const lit = useSharedValue(unread ? 1 : 0);
  useEffect(() => {
    lit.value = withDelay(unread ? 0 : Math.min(index, 8) * 45, withSpring(unread ? 1 : 0, { ...springs.snappy, overshootClamping: !unread }));
  }, [unread]);
  const row = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(Math.min(1, Math.max(0, lit.value)), [0, 1], [c.glass, c.surface3]),
    borderColor: interpolateColor(Math.min(1, Math.max(0, lit.value)), [0, 1], [c.border, c.borderStrong]),
  }));
  const dot = useAnimatedStyle(() => ({ opacity: Math.min(1, lit.value * 1.5), transform: [{ scale: Math.max(0, lit.value) }] }));
  return (
    <Animated.View
      entering={enter.up(index, 80)}
      layout={layout()}
      style={[styles.item, row]}
      accessible
      accessibilityLabel={`${unread ? "New. " : ""}${a.message} ${timeAgo(a.createdAt, now)}`}
    >
      <Animated.View entering={enter.pop(index, 240)}>
        <View style={styles.icon}>
          <LinearGradient colors={[kind.from, kind.to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.iconRound]} />
          <Text variant="lg">{kind.emoji}</Text>
        </View>
      </Animated.View>
      <View style={styles.body}>
        <Text variant="xs" weight="bold" tone="muted" caps>
          {kind.label}
        </Text>
        <Text variant="sm" weight="medium">
          {a.message}
        </Text>
        <Text variant="xs" tone="muted">
          {`${timeAgo(a.createdAt, now)} · ${formatDateTime(a.createdAt)}`}
        </Text>
      </View>
      <Animated.View style={[styles.dot, { backgroundColor: c.brand }, dot]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: "center", gap: space[2], paddingVertical: space[10] },
  emptyEmoji: { fontSize: 48, lineHeight: 56 },
  list: { gap: space[2] },
  item: { flexDirection: "row", gap: space[3], padding: space[3], borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, alignItems: "flex-start" },
  icon: { width: 44, height: 44, borderRadius: radius.md, alignItems: "center", justifyContent: "center", transform: [{ rotate: "-6deg" }] },
  iconRound: { borderRadius: radius.md },
  body: { flex: 1, gap: 3 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 6 },
});
