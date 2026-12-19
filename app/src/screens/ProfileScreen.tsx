// Your profile: a textured backdrop in your vibe, your avatar in a turning swirl ring, your
// numbers, the next milestone, your moments, and the controls to make it yours.
import { Feather } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState, type ReactNode } from "react";
import { Alert, ScrollView, Share, StyleSheet, View } from "react-native";
import { CountUp } from "../components/motion/Numbers";
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withDelay, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { Hero } from "../components/motion/Hero";
import { Avatar } from "../components/ui/Avatar";
import { Button } from "../components/ui/Button";
import { Field } from "../components/ui/Field";
import { IconButton } from "../components/ui/IconButton";
import { Chip, Panel, SectionTitle, Sticker } from "../components/ui/Pieces";
import { PressableScale } from "../components/ui/PressableScale";
import { Text } from "../components/ui/Text";
import { Aura, Grain } from "../components/ui/Texture";
import { useToast } from "../components/ui/Toast";
import type { ProfileChanges } from "../hooks/useKunect";
import { currentServer } from "../lib/api";
import { intervalLabel } from "../lib/format";
import { backdropIn, enter, haptic, springs } from "../lib/motion";
import { MOMENT } from "../lib/moments";
import { BRAND_GRADIENT, c, firstName, FONT, radius, space, VIBE, VIBE_ORDER, vibeOf } from "../lib/theme";
import type { StateResponse } from "../lib/types";

const EMOJIS = ["🌻", "🎧", "🦊", "🐼", "🌙", "⚡", "🍓", "🧃", "🎮", "📚", "🛹", "🌊", "🍜", "🪩", "🐸", "💫", "🎨"];
const MILESTONES = [
  { days: 1, emoji: "🌱", name: "day one" },
  { days: 7, emoji: "🌿", name: "one week" },
  { days: 30, emoji: "🌳", name: "one month" },
  { days: 100, emoji: "💫", name: "100 days" },
];
const BACKDROP = 330;

/** Wavy lines across the backdrop: the "texture" in place of a photo. */
function Waves({ color }: { color: string }) {
  const lines = Array.from({ length: 14 }, (_, i) => {
    const y = 8 + i * 7;
    return `M-5 ${y} C 15 ${y - 6}, 30 ${y + 6}, 50 ${y} S 85 ${y - 6}, 105 ${y}`;
  });
  return (
    <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
      {lines.map((d, i) => (
        <Path key={i} d={d} stroke={color} strokeWidth={1.6} fill="none" opacity={0.18 + (i % 3) * 0.06} />
      ))}
    </Svg>
  );
}

function Count({ value, label, i }: { value: string; label: string; i: number }) {
  return (
    <Animated.View entering={enter.up(i, 200)} style={styles.count} accessible accessibilityLabel={`${value} ${label}`}>
      {/^[0-9]+$/.test(value) ? (
        <CountUp value={Number(value)} delay={200 + i * 90} variant="xl" weight="heavy" align="center" />
      ) : (
        <Text variant="xl" weight="heavy" align="center">
          {value}
        </Text>
      )}
      <Text variant="xs" tone="muted" align="center">
        {label}
      </Text>
    </Animated.View>
  );
}

function Row({ icon, label, value, onPress, danger, loading }: { icon: keyof typeof Feather.glyphMap; label: string; value?: string; onPress?: () => void; danger?: boolean; loading?: boolean }) {
  const content = (
    <>
      <View style={[styles.rowIcon, { backgroundColor: danger ? c.dangerSoft : c.glassStrong }]}>
        <Feather name={icon} size={16} color={danger ? c.danger : c.text} />
      </View>
      <View style={styles.flex}>
        <Text weight="semibold" tone={danger ? "danger" : "default"}>
          {loading ? `${label}…` : label}
        </Text>
        {value && (
          <Text variant="xs" tone="muted" numberOfLines={1}>
            {value}
          </Text>
        )}
      </View>
      {onPress && <Feather name="chevron-right" size={18} color={c.text3} />}
    </>
  );
  return onPress ? (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={loading} style={styles.row} scaleTo={0.98}>
      {content}
    </PressableScale>
  ) : (
    <View style={styles.row} accessible accessibilityLabel={`${label}: ${value}`}>
      {content}
    </View>
  );
}

function Group({ children }: { children: ReactNode }) {
  return <Panel style={styles.group}>{children}</Panel>;
}

export function ProfileScreen({
  state,
  pending,
  onClose,
  onUpdate,
  onSignOut,
  onDeleteAccount,
  onReplayIntro,
}: {
  state: StateResponse;
  pending: string | null;
  onClose: () => void;
  onUpdate: (changes: ProfileChanges) => Promise<boolean>;
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => Promise<boolean>;
  onReplayIntro: () => void;
}) {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const me = state.me;
  const conn = state.connection?.status === "active" ? state.connection : null;
  const partner = state.connection?.partner ?? null;
  const v = VIBE[vibeOf(me)];
  const [name, setName] = useState(me.name);
  const [mood, setMood] = useState(me.mood ?? "");
  const [signingOut, setSigningOut] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const saving = pending === "profile";
  // Below-the-fold sections mount once the opening flight has landed, so the first frames of
  // the transition only have the header to draw and stay smooth.
  const [rest, setRest] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setRest(true), 380);
    return () => clearTimeout(t);
  }, []);

  // Keep the fields in step if the profile changes elsewhere (for example on the server).
  useEffect(() => setName(me.name), [me.name]);
  useEffect(() => setMood(me.mood ?? ""), [me.mood]);

  const days = conn?.activatedAt ? Math.max(1, Math.ceil((Date.now() - new Date(conn.activatedAt).getTime()) / 86_400_000)) : 0;
  const checkIns = conn ? conn.shares.mine + conn.shares.partner : 0;
  const next = MILESTONES.find((m) => m.days > days) ?? MILESTONES[MILESTONES.length - 1];
  const prev = [...MILESTONES].reverse().find((m) => m.days <= days);
  const progress = Math.min(1, days / next.days);
  const bar = useSharedValue(0);
  useEffect(() => {
    bar.value = withDelay(450, withSpring(progress, springs.gentle));
  }, [progress, bar]);
  const barStyle = useAnimatedStyle(() => ({ width: `${Math.max(4, bar.value * 100)}%` }));

  const moments = state.notifications.slice(0, 12);

  // Scroll-linked motion: the backdrop drifts at half speed (and stretches if you pull down),
  // the avatar shrinks back as you scroll, and the header turns solid with your name in it.
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const parallax = useAnimatedStyle(() => {
    const y = scrollY.value;
    return {
      transform: [{ translateY: y < 0 ? y / 2 : y * 0.45 }, { scale: y < 0 ? 1 + -y / (BACKDROP * 0.9) : 1 }],
    };
  });
  const avatarScroll = useAnimatedStyle(() => ({
    transform: [
      { scale: interpolate(scrollY.value, [-120, 0, 220], [1.08, 1, 0.78], Extrapolation.CLAMP) },
      { translateY: interpolate(scrollY.value, [0, 220], [0, 24], Extrapolation.CLAMP) },
    ],
    opacity: interpolate(scrollY.value, [140, 260], [1, 0], Extrapolation.CLAMP),
  }));
  const headerBg = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [170, 230], [0, 1], Extrapolation.CLAMP) }));
  const headerHandle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [170, 230], [1, 0], Extrapolation.CLAMP) }));
  const headerName = useAnimatedStyle(() => ({
    opacity: interpolate(scrollY.value, [200, 250], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(scrollY.value, [200, 250], [10, 0], Extrapolation.CLAMP) }],
  }));
  const dirtyText = name.trim() !== me.name || (mood.trim() || null) !== me.mood;

  function confirmDelete() {
    Alert.alert(
      "Delete your account?",
      state.connection
        ? "Your connection ends and your partner is told. Your account, locations and alerts are deleted. This can't be undone."
        : "Your account and alerts are deleted. This can't be undone.",
      [
        { text: "Keep my account", style: "cancel" },
        {
          text: "Delete account",
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            if (!(await onDeleteAccount())) setDeleting(false);
          },
        },
      ],
    );
  }

  return (
    <View style={styles.screen} accessibilityViewIsModal>
      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: insets.bottom + space[12] }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Backdrop */}
        <Animated.View entering={backdropIn} style={[styles.backdrop, { height: BACKDROP + insets.top }]}>
          <Animated.View style={[StyleSheet.absoluteFill, parallax]}>
          <LinearGradient colors={[v.from, v.to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Aura
            blobs={[
              { x: 0.85, y: 0.15, r: 0.55, color: "#FFFFFF", opacity: 0.35 },
              { x: 0.1, y: 0.8, r: 0.6, color: "#000000", opacity: 0.45 },
            ]}
          />
          <Waves color={v.ink} />
          <Grain opacity={0.9} />
          </Animated.View>
          <LinearGradient colors={["rgba(10,9,14,0)", "rgba(10,9,14,0.55)", c.bg]} locations={[0.35, 0.7, 1]} style={StyleSheet.absoluteFill} />
        </Animated.View>

        {/* Room for the header, which floats above the scroll. */}
        <View style={{ height: insets.top + space[2] + 44 }} />

        <View style={[styles.hero, { marginTop: BACKDROP - 205 }]}>
          <Animated.View style={[styles.avatarWrap, avatarScroll]}>
            <Hero tag="me" returnTo>
              <Avatar person={me} size={140} ring="swirl" label={`${me.name}'s avatar`} />
            </Hero>
            <Animated.View entering={enter.pop(0, 480)} style={styles.badge}>
              <Sticker emoji={partner?.emoji ?? (partner ? "🔗" : "✨")} size={50} tilt={12} />
            </Animated.View>
          </Animated.View>

          <Animated.View entering={enter.up(0, 120)} style={styles.nameBlock}>
            <Text variant="2xl" weight="heavy" align="center" accessibilityRole="header">
              {me.name}
            </Text>
            {me.mood && (
              <Text serif variant="lg" tone="secondary" align="center">
                {`“${me.mood}”`}
              </Text>
            )}
          </Animated.View>

          <Animated.View entering={enter.up(0, 170)} style={styles.tags}>
            <Chip emoji={v.emoji}>{v.name.toLowerCase()}</Chip>
            <Chip emoji="🗓️">{`since ${new Date(me.joinedAt).toLocaleDateString([], { month: "short", year: "numeric" }).toLowerCase()}`}</Chip>
            {partner ? <Chip emoji="🔗" tone="lime">{`with ${firstName(partner.name)}`}</Chip> : <Chip emoji="🫧">solo for now</Chip>}
          </Animated.View>

          <View style={styles.counts}>
            <Count i={0} value={String(days)} label={days === 1 ? "day together" : "days together"} />
            <View style={styles.countLine} />
            <Count i={1} value={String(checkIns)} label="check-ins" />
            <View style={styles.countLine} />
            <Count i={2} value={conn ? (conn.intervalMinutes === 60 ? "1h" : `${conn.intervalMinutes}m`) : "—"} label="interval" />
          </View>
        </View>

        {rest && (
        <View style={styles.body}>
          {/* Milestone */}
          <Animated.View entering={enter.up(0)}>
            <Panel>
              <View style={styles.milestoneHead}>
                <Text variant="lg" weight="bold" style={styles.flex}>
                  {conn ? (days >= 100 ? "100 days together 💫" : `next up: ${next.name}`) : "connect to start your streak"}
                </Text>
                <Feather name="info" size={16} color={c.text3} accessibilityLabel="Milestones count days connected, not places" />
              </View>
              <View style={styles.track}>
                <Animated.View style={[styles.fill, barStyle]}>
                  <LinearGradient colors={BRAND_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
                </Animated.View>
              </View>
              <View style={styles.milestoneFoot}>
                <Text variant="sm" tone="secondary" style={styles.flex}>
                  {conn ? `${days} of ${next.days} ${next.days === 1 ? "day" : "days"}${prev ? ` · ${prev.name} unlocked` : ""}` : "milestones count the days you're connected"}
                </Text>
                <View style={styles.badges}>
                  {MILESTONES.map((m, i) => (
                    <View key={m.days} style={[styles.miniBadge, { opacity: days >= m.days ? 1 : 0.3, transform: [{ rotate: `${i % 2 ? 6 : -6}deg` }] }]}>
                      <Text variant="md">{m.emoji}</Text>
                    </View>
                  ))}
                </View>
              </View>
            </Panel>
          </Animated.View>

          {/* Moments */}
          <View style={styles.momentsSection}>
            <View style={styles.pad}>
              <SectionTitle title="📌 moments" aside={moments.length ? "newest first" : undefined} />
            </View>
            {moments.length === 0 ? (
              <Text variant="sm" tone="muted" style={styles.pad}>
                Moments show up here as things happen between you two.
              </Text>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.momentsRow}>
                {moments.map((n, i) => {
                  const m = MOMENT[n.type] ?? MOMENT.request_cancelled;
                  return (
                    <Animated.View key={n.id} entering={enter.right(i, 80)} style={styles.moment} accessible accessibilityLabel={n.message}>
                      <LinearGradient colors={[m.from, m.to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                      <Grain opacity={0.6} />
                      <Text style={styles.momentEmoji}>{m.emoji}</Text>
                      <View>
                        <Text variant="sm" weight="heavy" style={styles.momentText}>
                          {m.label}
                        </Text>
                        <Text variant="xs" weight="semibold" style={styles.momentDate}>
                          {new Date(n.createdAt).toLocaleDateString([], { month: "short", day: "numeric" })}
                        </Text>
                      </View>
                    </Animated.View>
                  );
                })}
              </ScrollView>
            )}
          </View>

          {/* Make it yours */}
          <SectionTitle title="make it yours" />
          <Panel>
            <Text variant="xs" weight="semibold" tone="secondary" caps>
              your vibe
            </Text>
            <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Your vibe">
              {VIBE_ORDER.map((key) => {
                const sw = VIBE[key];
                const selected = vibeOf(me) === key;
                return (
                  <PressableScale
                    key={key}
                    accessibilityRole="radio"
                    accessibilityLabel={sw.name}
                    accessibilityState={{ checked: selected, disabled: saving }}
                    disabled={saving}
                    scaleTo={0.85}
                    onPress={() => {
                      if (selected) return;
                      haptic.select();
                      onUpdate({ vibe: key });
                    }}
                    style={styles.swatch}
                  >
                    {/* The white ring pops onto the newly chosen color. */}
                    {selected && <Animated.View key={key} entering={enter.pop()} style={styles.swatchRing} />}
                    <LinearGradient colors={[sw.from, sw.to]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.swatchFill} />
                  </PressableScale>
                );
              })}
            </View>

            <Text variant="xs" weight="semibold" tone="secondary" caps>
              your emoji
            </Text>
            <View style={styles.emojis} accessibilityRole="radiogroup" accessibilityLabel="Your emoji">
              <PressableScale
                accessibilityRole="radio"
                accessibilityLabel="No emoji, show my initials"
                accessibilityState={{ checked: !me.emoji, disabled: saving }}
                disabled={saving}
                scaleTo={0.85}
                onPress={() => {
                  if (!me.emoji) return;
                  haptic.select();
                  onUpdate({ emoji: null });
                }}
                style={[styles.emoji, !me.emoji && styles.emojiOn]}
              >
                <Text variant="xs" weight="heavy">
                  Aa
                </Text>
              </PressableScale>
              {EMOJIS.map((e) => (
                <PressableScale
                  key={e}
                  accessibilityRole="radio"
                  accessibilityLabel={e}
                  accessibilityState={{ checked: me.emoji === e, disabled: saving }}
                  disabled={saving}
                  scaleTo={0.8}
                  tilt={-8}
                  onPress={() => {
                    if (me.emoji === e) return;
                    haptic.select();
                    onUpdate({ emoji: e });
                  }}
                  style={[styles.emoji, me.emoji === e && styles.emojiOn]}
                >
                  <Animated.View key={me.emoji === e ? "on" : "off"} entering={me.emoji === e ? enter.pop() : undefined}>
                    <Text variant="lg">{e}</Text>
                  </Animated.View>
                </PressableScale>
              ))}
            </View>

            <Field label="Name" value={name} onChangeText={setName} maxLength={40} autoComplete="given-name" hint="Your partner sees this name." />
            <Field
              label="Status"
              value={mood}
              onChangeText={setMood}
              maxLength={40}
              placeholder="e.g. heading home 🏠"
              hint={`${firstName(partner?.name ?? "Your partner")} sees this under your name. Leave it empty to hide it.`}
            />
            <Button
              variant="primary"
              block
              icon="check"
              loading={saving}
              disabled={!dirtyText || !name.trim()}
              onPress={async () => {
                if (await onUpdate({ name: name.trim(), mood: mood.trim() || null })) toast("Profile saved", "success");
              }}
            >
              Save
            </Button>
          </Panel>

          {/* Invite code */}
          <Panel>
            <View style={styles.codeRow}>
              <View style={styles.flex}>
                <Text variant="xs" weight="semibold" tone="secondary" caps>
                  your invite code
                </Text>
                <Text mono style={styles.code}>
                  {me.inviteCode}
                </Text>
              </View>
              <Button
                size="sm"
                variant="lime"
                icon="copy"
                onPress={async () => {
                  await Clipboard.setStringAsync(me.inviteCode);
                  toast("Invite code copied", "success");
                }}
              >
                Copy
              </Button>
            </View>
          </Panel>

          {/* App and account */}
          <Group>
            <Row icon="server" label="Server" value={currentServer()} />
            <Row icon="play-circle" label="Replay intro" onPress={onReplayIntro} />
            <Row
              icon="log-out"
              label="Sign out"
              loading={signingOut}
              onPress={async () => {
                setSigningOut(true);
                await onSignOut();
                setSigningOut(false);
              }}
            />
            <Row icon="trash-2" label="Delete account" danger loading={deleting} onPress={confirmDelete} />
          </Group>

          <Text variant="xs" tone="muted" align="center">
            {conn ? `Sharing every ${intervalLabel(conn.intervalMinutes)} with ${partner?.name}. Either of you can stop anytime.` : "Nothing is shared until you and your person both say yes."}
          </Text>
        </View>
        )}
      </Animated.ScrollView>

      <View style={[styles.header, { paddingTop: insets.top + space[2] }]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.headerBg, headerBg]} />
        <IconButton icon="chevron-left" label="Back" tone="dark" onPress={onClose} />
        <View style={styles.headerMid}>
          <Animated.Text style={[styles.handle, headerHandle]}>{`@${firstName(me.name).toLowerCase()}`}</Animated.Text>
          <Animated.View style={[styles.headerName, headerName]}>
            <Avatar person={me} size={26} />
            <Text weight="bold">{me.name}</Text>
          </Animated.View>
        </View>
        <IconButton
          icon="share"
          label="Share your invite code"
          tone="dark"
          onPress={() => Share.share({ message: `Connect with me on Kunect. My invite code is ${me.inviteCode}.` }).catch(() => {})}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  flex: { flex: 1 },
  backdrop: { position: "absolute", top: 0, left: 0, right: 0, overflow: "hidden" },
  header: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space[4], paddingBottom: space[2] },
  headerBg: { backgroundColor: "rgba(10,9,14,0.94)", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border },
  headerMid: { flex: 1, alignItems: "center", justifyContent: "center", height: 44 },
  headerName: { position: "absolute", flexDirection: "row", alignItems: "center", gap: space[2] },
  handle: { color: "#fff", fontFamily: FONT.bold, fontSize: 16, textShadowColor: "rgba(0,0,0,0.4)", textShadowRadius: 6 },
  hero: { alignItems: "center", gap: space[3], paddingHorizontal: space[5] },
  avatarWrap: { width: 140, height: 140 },
  badge: { position: "absolute", right: -26, top: -6 },
  nameBlock: { alignItems: "center", gap: 2, marginTop: space[1] },
  tags: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space[2] },
  counts: { flexDirection: "row", alignItems: "center", alignSelf: "stretch", marginTop: space[2] },
  count: { flex: 1, gap: 2 },
  countLine: { width: StyleSheet.hairlineWidth, height: 32, backgroundColor: c.borderStrong },
  body: { paddingHorizontal: space[4], gap: space[4], marginTop: space[5] },
  milestoneHead: { flexDirection: "row", alignItems: "center", gap: space[2] },
  track: { height: 10, borderRadius: 5, backgroundColor: c.glassStrong, overflow: "hidden" },
  fill: { height: 10, borderRadius: 5, overflow: "hidden" },
  milestoneFoot: { flexDirection: "row", alignItems: "center", gap: space[2] },
  badges: { flexDirection: "row", gap: 6 },
  miniBadge: { width: 34, height: 34, borderRadius: 10, backgroundColor: c.surface3, alignItems: "center", justifyContent: "center" },
  momentsSection: { gap: space[3], marginHorizontal: -space[4] },
  pad: { paddingHorizontal: space[5] },
  momentsRow: { paddingHorizontal: space[4], gap: space[2] },
  moment: { width: 112, height: 140, borderRadius: radius.lg, overflow: "hidden", padding: space[3], justifyContent: "space-between" },
  momentEmoji: { fontSize: 34, lineHeight: 42 },
  momentText: { color: "#fff" },
  momentDate: { color: "rgba(255,255,255,0.75)" },
  swatches: { flexDirection: "row", justifyContent: "space-between" },
  swatch: { width: 46, height: 46, borderRadius: 23, padding: 5 },
  swatchRing: { ...StyleSheet.absoluteFill, borderRadius: 23, borderWidth: 3, borderColor: "#fff" },
  swatchFill: { flex: 1, borderRadius: 20 },
  emojis: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  emoji: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: c.glass },
  emojiOn: { backgroundColor: c.brandSoft, borderWidth: 2, borderColor: c.brand },
  codeRow: { flexDirection: "row", alignItems: "center", gap: space[3] },
  code: { fontSize: 30, lineHeight: 36, letterSpacing: 6, color: c.text },
  group: { padding: space[2], gap: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[3], paddingHorizontal: space[3], borderRadius: radius.md },
  rowIcon: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center" },
});
