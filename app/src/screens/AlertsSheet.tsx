// Everything that happened, for both of you: requests, pauses, disconnects, quiet partners.
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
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
  onMarkRead: () => void;
}) {
  const { c } = useTheme();
  // Alerts that were unread when the sheet opened stay highlighted until it closes.
  const highlighted = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!open) return;
    highlighted.current = new Set(alerts.filter((a) => !a.read).map((a) => a.id));
    if (unreadCount > 0) onMarkRead();
    // Runs once each time the sheet opens; the other values are read at that moment.
  }, [open]);

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Alerts"
      headerAction={unreadCount > 0 ? <Button size="sm" variant="glass" onPress={onMarkRead}>Mark all read</Button> : undefined}
    >
      {alerts.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyEmoji}>🌙</Text>
          <Text variant="lg" weight="bold">
            all quiet
          </Text>
          <Text variant="sm" tone="muted" align="center">
            You'll see requests, pauses and disconnects here, for both of you.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {alerts.map((a, i) => {
            const kind = MOMENT[a.type] ?? MOMENT.request_cancelled;
            const unread = !a.read || highlighted.current.has(a.id);
            return (
              <Animated.View
                key={a.id}
                entering={FadeInDown.delay(Math.min(i, 8) * 35).duration(260)}
                style={[styles.item, { backgroundColor: unread ? c.surface3 : c.glass, borderColor: unread ? c.borderStrong : c.border }]}
                accessible
                accessibilityLabel={`${unread ? "New. " : ""}${a.message} ${timeAgo(a.createdAt, now)}`}
              >
                <View style={styles.icon}>
                  <LinearGradient colors={[kind.from, kind.to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.iconRound]} />
                  <Text variant="lg">{kind.emoji}</Text>
                </View>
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
                {unread && <View style={[styles.dot, { backgroundColor: c.brand }]} />}
              </Animated.View>
            );
          })}
        </View>
      )}
    </Sheet>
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
