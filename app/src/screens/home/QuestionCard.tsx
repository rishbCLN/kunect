// Today's question: one question a day for the two of you. Write yours, and theirs flips over
// to show itself, the way a card turns face up. Until you answer, theirs stays face down.
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";
import { Button } from "../../components/ui/Button";
import { GradientPanel, Chip } from "../../components/ui/Pieces";
import { Text } from "../../components/ui/Text";
import { enter, flipIn } from "../../lib/motion";
import { c, firstName, FONT, radius, space } from "../../lib/theme";
import type { QuestionState } from "../../lib/types";

export function QuestionCard({ q, partner, busy, onAnswer }: { q: QuestionState; partner: string; busy: boolean; onAnswer: (a: string) => Promise<boolean> }) {
  const [draft, setDraft] = useState("");
  const name = firstName(partner);
  return (
    <GradientPanel colors={["#2A1640", "#17101F", "#0F0B16"]} style={styles.card}>
      <View style={styles.top}>
        <Text variant="sm" weight="bold" tone="secondary">
          TODAY'S QUESTION
        </Text>
        {q.streak > 0 && <Chip emoji="🔥" tone="glass">{`${q.streak} ${q.streak === 1 ? "day" : "days"} in a row`}</Chip>}
      </View>
      <Text serif style={styles.question} accessibilityRole="header">
        {q.text}
      </Text>

      {q.mine ? (
        <View style={styles.answers}>
          <Bubble who="You" text={q.mine} />
          {q.partner ? (
            <Animated.View key="theirs" entering={flipIn}>
              <Bubble who={name} text={q.partner} theirs />
            </Animated.View>
          ) : (
            <Text variant="sm" tone="muted">{`Waiting for ${name}. You'll see their answer as soon as they write it.`}</Text>
          )}
        </View>
      ) : (
        <Animated.View entering={enter.up()} style={styles.answers}>
          <Text variant="xs" tone={q.partnerAnswered ? "lime" : "muted"}>
            {q.partnerAnswered ? `${name} answered. Write yours to see it.` : `Answer first, or wait for ${name}. Neither of you sees the other's until you've both answered.`}
          </Text>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Your answer"
            placeholderTextColor={c.text3}
            multiline
            maxLength={500}
            style={styles.input}
            accessibilityLabel="Your answer to today's question"
          />
          <Button
            variant="lime"
            size="sm"
            icon="send"
            disabled={!draft.trim() || busy}
            loading={busy}
            onPress={async () => {
              if (await onAnswer(draft.trim())) setDraft("");
            }}
          >
            {q.partnerAnswered ? "Answer and reveal" : "Answer"}
          </Button>
        </Animated.View>
      )}
    </GradientPanel>
  );
}

function Bubble({ who, text, theirs }: { who: string; text: string; theirs?: boolean }) {
  return (
    <View style={[styles.bubble, theirs ? styles.theirs : styles.mine]}>
      <Text variant="xs" weight="bold" tone={theirs ? "lime" : "secondary"}>
        {who}
      </Text>
      <Text variant="md">{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: space[5], gap: space[3], borderRadius: radius.xxl },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  question: { fontSize: 30, lineHeight: 34, color: "#fff", letterSpacing: -0.5 },
  answers: { gap: space[2] },
  input: { minHeight: 64, maxHeight: 140, borderRadius: radius.lg, backgroundColor: "rgba(255,255,255,0.07)", color: c.text, padding: space[3], fontFamily: FONT.regular, fontSize: 16, textAlignVertical: "top" },
  bubble: { padding: space[3], borderRadius: radius.lg, gap: 2 },
  mine: { backgroundColor: "rgba(255,255,255,0.07)" },
  theirs: { backgroundColor: "rgba(200,255,77,0.1)", borderWidth: StyleSheet.hairlineWidth, borderColor: "rgba(200,255,77,0.4)" },
});
