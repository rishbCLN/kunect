// Not connected yet: share your code, or enter your partner's.
import * as Clipboard from "expo-clipboard";
import { useState } from "react";
import { Share, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { enter } from "../../lib/motion";
import { useShake } from "../../components/motion/useShake";
import { Button } from "../../components/ui/Button";
import { CodeInput } from "../../components/ui/CodeInput";
import { CodeTiles } from "../../components/ui/CodeTiles";
import { GradientText } from "../../components/ui/GradientText";
import { Panel, Sticker } from "../../components/ui/Pieces";
import { Text } from "../../components/ui/Text";
import { useToast } from "../../components/ui/Toast";
import { c, radius, space } from "../../lib/theme";
import type { PublicUser } from "../../lib/types";

export const PROMISES = [
  { emoji: "🤝", title: "both say yes", text: "Nothing is shared until your person accepts.", tilt: -4, bg: "#2A1D3F" },
  { emoji: "👀", title: "you both see it", text: "Two-way, and always shown on screen.", tilt: 3, bg: "#14262A" },
  { emoji: "✋", title: "stop anytime", text: "Either of you can pause or disconnect in one tap.", tilt: -2, bg: "#2E1A22" },
] as const;

/** The three consent promises, as tilted cards. */
export function PromiseCards() {
  return (
    <View style={styles.promises}>
      {PROMISES.map((p, i) => (
        <Animated.View key={p.title} entering={enter.pop(i, 260)} style={styles.promiseSlot}>
          <View style={[styles.promise, { backgroundColor: p.bg, transform: [{ rotate: `${p.tilt}deg` }] }]} accessible accessibilityLabel={`${p.title}. ${p.text}`}>
            <Text style={styles.promiseEmoji}>{p.emoji}</Text>
            <Text variant="md" weight="bold">
              {p.title}
            </Text>
            <Text variant="xs" tone="secondary">
              {p.text}
            </Text>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

export function ConnectStage({ me, onRequest, sending }: { me: PublicUser; onRequest: (code: string) => Promise<boolean>; sending: boolean }) {
  const toast = useToast();
  const [code, setCode] = useState("");
  const { style: shake, shake: doShake } = useShake();

  async function submit() {
    if (code.length !== 6 || sending) return;
    if (await onRequest(code)) setCode("");
    else doShake();
  }

  return (
    <View style={styles.stage}>
      <Animated.View entering={enter.up(0)} style={styles.header}>
        <Text variant="3xl" weight="heavy" accessibilityRole="header">
          find your
        </Text>
        <GradientText serif style={styles.serifBig}>
          person
        </GradientText>
        <Text tone="secondary" style={styles.lead}>
          Kunect only works between two people who both say yes. Nothing is shared until your person accepts.
        </Text>
      </Animated.View>

      <Animated.View entering={enter.up(1, 40)}>
        <Panel>
          <View style={styles.panelHead}>
            <Text variant="lg" weight="bold" accessibilityRole="header">
              your code
            </Text>
            <Text variant="sm" tone="muted">
              send it however you like
            </Text>
          </View>
          <CodeTiles code={me.inviteCode} />
          <View style={styles.buttons}>
            <Button
              icon="copy"
              variant="glass"
              style={styles.grow}
              onPress={async () => {
                await Clipboard.setStringAsync(me.inviteCode);
                toast("Invite code copied", "success");
              }}
            >
              Copy
            </Button>
            <Button
              icon="share"
              variant="lime"
              style={styles.grow}
              onPress={() => Share.share({ message: `Connect with me on Kunect. My invite code is ${me.inviteCode}.` }).catch(() => {})}
            >
              Share
            </Button>
          </View>
        </Panel>
      </Animated.View>

      <Animated.View entering={enter.up(2, 40)}>
        <Panel>
          <Sticker emoji="💌" size={46} tilt={14} style={styles.sticker} />
          <View style={styles.panelHead}>
            <Text variant="lg" weight="bold" accessibilityRole="header">
              got their code?
            </Text>
            <Text variant="sm" tone="muted">
              they'll get a request to accept or decline
            </Text>
          </View>
          <Animated.View style={shake}>
            <CodeInput label="Partner's invite code" value={code} onChange={setCode} editable={!sending} onSubmit={submit} />
          </Animated.View>
          <Button variant="primary" size="lg" icon="send" block loading={sending} disabled={code.length !== 6} onPress={submit}>
            Send request
          </Button>
        </Panel>
      </Animated.View>

      <PromiseCards />
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { gap: space[5] },
  header: { paddingHorizontal: space[2], paddingTop: space[4] },
  serifBig: { fontSize: 72, lineHeight: 78, marginTop: -10 },
  lead: { marginTop: space[2] },
  panelHead: { gap: 2 },
  buttons: { flexDirection: "row", gap: space[2] },
  grow: { flexGrow: 1 },
  sticker: { position: "absolute", right: space[4], top: -space[2] },
  promises: { flexDirection: "row", gap: space[2], paddingHorizontal: space[1], paddingVertical: space[2] },
  promiseSlot: { flex: 1 },
  promise: { flex: 1, borderRadius: radius.lg, padding: space[3], gap: space[1], borderWidth: StyleSheet.hairlineWidth, borderColor: c.border },
  promiseEmoji: { fontSize: 26, lineHeight: 32 },
});
