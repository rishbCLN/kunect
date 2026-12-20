// "What you share": every signal that leaves your phone, each with its own switch, next to
// whether your partner shares theirs. Everything here is about you, and only you can switch it.
// The list of what Kunect never shares sits at the bottom, so the line is visible.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { Chip } from "../../components/ui/Pieces";
import { Sheet } from "../../components/ui/Sheet";
import { Text } from "../../components/ui/Text";
import { Toggle } from "../../components/ui/Toggle";
import { intervalLabel } from "../../lib/format";
import { enter } from "../../lib/motion";
import { c, firstName, radius, space } from "../../lib/theme";
import type { ConnectionView, SignalSettings } from "../../lib/types";

export type SharingKey = keyof SignalSettings;

interface RowSpec {
  key: SharingKey;
  emoji: string;
  title: string;
  body: (partner: string) => string;
}

export const SHARING_ROWS: RowSpec[] = [
  {
    key: "battery",
    emoji: "🔋",
    title: "Battery",
    body: (p) => `Your battery level and whether it's charging, with each share. ${p} is told once if it drops to 15%, so a quiet phone isn't a worry.`,
  },
  {
    key: "motion",
    emoji: "🚶",
    title: "Movement",
    body: () => "Whether you're still, walking, cycling or driving, and how long you've been at a spot. From your phone's motion sensor if you allow it, otherwise from GPS speed.",
  },
];

const NEVER = ["Messages, calls or notifications", "Other apps or what you do in them", "Camera or microphone", "Anything while sharing is paused"];

export function SharingSheet({
  open,
  onClose,
  connection,
  pending,
  onSet,
  extra,
}: {
  open: boolean;
  onClose: () => void;
  connection: ConnectionView;
  pending: string | null;
  onSet: (key: SharingKey, value: boolean) => void;
  /** Rows that aren't plain switches (sharing while the app is closed). */
  extra?: ReactNode;
}) {
  const partner = firstName(connection.partner.name);
  const { mine, partner: theirs } = connection.sharing;
  return (
    <Sheet open={open} onClose={onClose} title="What you share">
      <Text variant="sm" tone="secondary" style={styles.lead}>
        {`Each switch is about you, and only you can change it. ${partner} sees this list for you, and you see theirs.`}
      </Text>

      <Row i={0} emoji="📍" title="Location" partnerOn status={connection.paused ? "paused" : `every ${intervalLabel(connection.intervalMinutes)}`} partner={partner}>
        {connection.paused ? "Paused for both of you." : "Always on while you're connected. To stop it, pause for both or disconnect."}
      </Row>
      {extra}
      {SHARING_ROWS.map((r, i) => (
        <Row
          key={r.key}
          i={i + 1}
          emoji={r.emoji}
          title={r.title}
          partner={partner}
          partnerOn={theirs[r.key]}
          control={<Toggle label={`Share your ${r.title.toLowerCase()}`} value={mine[r.key]} busy={pending === `sharing:${r.key}`} disabled={pending !== null && pending !== `sharing:${r.key}`} onChange={(v) => onSet(r.key, v)} />}
        >
          {r.body(partner)}
        </Row>
      ))}

      <View style={styles.never}>
        <Text variant="sm" weight="bold">
          Kunect never shares
        </Text>
        {NEVER.map((line) => (
          <Text key={line} variant="sm" tone="muted">
            {`✕  ${line}`}
          </Text>
        ))}
      </View>
    </Sheet>
  );
}

export function Row({
  i,
  emoji,
  title,
  partner,
  partnerOn,
  status,
  control,
  children,
}: {
  i: number;
  emoji: string;
  title: string;
  partner: string;
  partnerOn: boolean;
  status?: string;
  control?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Animated.View entering={enter.up(i)} style={styles.row}>
      <View style={styles.tile}>
        <Text style={styles.emoji}>{emoji}</Text>
      </View>
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Text variant="md" weight="bold">
            {title}
          </Text>
          {status && (
            <Text variant="xs" weight="bold" tone="lime">
              {status}
            </Text>
          )}
        </View>
        <Text variant="sm" tone="secondary">
          {children}
        </Text>
        <Chip tone={partnerOn ? "lime" : "glass"} style={styles.chip}>{partnerOn ? `${partner} shares theirs` : `${partner} doesn't`}</Chip>
      </View>
      {control}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  lead: { marginBottom: space[4] },
  row: { flexDirection: "row", alignItems: "flex-start", gap: space[3], paddingVertical: space[3], borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
  tile: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: c.surface3, alignItems: "center", justifyContent: "center" },
  emoji: { fontSize: 22, lineHeight: 28 },
  body: { flex: 1, gap: space[1] },
  titleRow: { flexDirection: "row", alignItems: "baseline", gap: space[2] },
  chip: { alignSelf: "flex-start", marginTop: space[1] },
  never: { marginTop: space[4], padding: space[4], borderRadius: radius.lg, backgroundColor: c.surface, gap: space[1] },
});
