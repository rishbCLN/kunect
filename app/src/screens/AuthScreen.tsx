// Sign in or create an account. Also where you can point the app at your computer's server.
import { Feather } from "@expo/vector-icons";
import { useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { Float } from "../components/motion/Float";
import { useShake } from "../components/motion/useShake";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "../components/ui/Button";
import { Field, type FieldRef } from "../components/ui/Field";
import { GradientText } from "../components/ui/GradientText";
import { Wordmark } from "../components/ui/Logo";
import { Banner, Panel, Sticker } from "../components/ui/Pieces";
import { Text } from "../components/ui/Text";
import { Aura, Grain } from "../components/ui/Texture";
import { api, currentServer, saveToken, setServer } from "../lib/api";
import { enter, exit, layout } from "../lib/motion";
import { BRAND, radius, space, useTheme } from "../lib/theme";

type Mode = "login" | "signup";

const COPY = {
  login: { title: "welcome back", lead: "Sign in to see your person.", button: "Sign in", switchText: "New here?", switchLink: "Make an account" },
  signup: { title: "make an account", lead: "Takes a minute. Then you swap codes with your person.", button: "Let's go", switchText: "Already in?", switchLink: "Sign in" },
} as const;

export function AuthScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const { c } = useTheme();
  const [mode, setMode] = useState<Mode>("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [serverOpen, setServerOpen] = useState(false);
  const [server, setServerText] = useState(currentServer());
  const [check, setCheck] = useState<"idle" | "checking" | "ok" | "fail">("idle");
  const emailRef = useRef<FieldRef>(null);
  const passwordRef = useRef<FieldRef>(null);
  const { style: shake, shake: doShake } = useShake();
  const copy = COPY[mode];

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const body = mode === "signup" ? { name, email, password } : { email, password };
      const res = await api<{ token: string }>(`/api/auth/${mode}`, body);
      await saveToken(res.token);
      onSignedIn();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
      doShake();
    }
  }

  async function testServer() {
    const s = await setServer(server);
    setServerText(s);
    setCheck("checking");
    try {
      const res = await api<{ service?: string }>("/");
      setCheck(res.service === "kunect-api" ? "ok" : "fail");
    } catch {
      setCheck("fail");
    }
  }

  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: c.bg }]}>
      <Aura
        blobs={[
          { x: 0.05, y: 0.02, r: 0.6, color: BRAND.violet, opacity: 0.75 },
          { x: 1.0, y: 0.12, r: 0.55, color: BRAND.rose, opacity: 0.6 },
          { x: 0.5, y: 0.42, r: 0.45, color: "#FF8A3D", opacity: 0.22 },
        ]}
      />
      <Grain opacity={0.45} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.hero}>
            <Animated.View entering={enter.fade(60)}>
              <Wordmark size={34} />
            </Animated.View>
            <View style={styles.poster}>
              <Animated.View entering={enter.up(0, 120)}>
                <Text weight="heavy" style={styles.posterTop}>
                  stay close,
                </Text>
              </Animated.View>
              <Animated.View entering={enter.up(1, 140)}>
                <GradientText serif style={styles.posterBottom} colors={["#FFFFFF", "#FFC2DE", "#C9B6FF"]}>
                  by choice
                </GradientText>
              </Animated.View>
              <Float seed={1} style={styles.s1} entering={enter.pop(0, 480)}>
                <Sticker emoji="🫶" size={54} tilt={14} />
              </Float>
              <Float seed={3} style={styles.s2} entering={enter.pop(1, 520)} amount={4} sway={6}>
                <Sticker emoji="📍" size={42} tilt={-12} />
              </Float>
            </View>
            <Animated.View entering={enter.fade(380)}>
              <Text variant="md" weight="medium" tone="secondary">
                Location sharing for two, only when you both say yes.
              </Text>
            </Animated.View>
          </View>

          <Animated.View entering={enter.up(0, 420)}>
          <Panel>
          <Animated.View key={mode} entering={enter.up()} style={styles.header}>
            <Text variant="xl" weight="heavy" accessibilityRole="header">
              {copy.title}
            </Text>
            <Text variant="sm" tone="secondary">{copy.lead}</Text>
          </Animated.View>

          <Animated.View style={[styles.form, shake]} layout={layout()}>
            {error && (
              <Banner tone="danger" key="error">
                {error}
              </Banner>
            )}
            {mode === "signup" && (
              <Animated.View entering={enter.up()} exiting={exit.fade()}>
                <Field
                  label="Your name"
                  icon="user"
                  value={name}
                  onChangeText={setName}
                  maxLength={40}
                  autoComplete="given-name"
                  textContentType="givenName"
                  returnKeyType="next"
                  onSubmitEditing={() => emailRef.current?.focus()}
                  hint="Your partner sees this name."
                />
              </Animated.View>
            )}
            <Field
              ref={emailRef}
              label="Email"
              icon="mail"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
            <Field
              ref={passwordRef}
              label="Password"
              icon="lock"
              password
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              textContentType={mode === "login" ? "password" : "newPassword"}
              returnKeyType="go"
              onSubmitEditing={submit}
              hint={mode === "signup" ? "At least 8 characters." : undefined}
            />
            <Button variant="primary" size="lg" block iconRight="arrow-right" loading={busy} onPress={submit}>
              {copy.button}
            </Button>
          </Animated.View>
          </Panel>
          </Animated.View>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setMode(mode === "login" ? "signup" : "login");
              setError(null);
            }}
            style={styles.switch}
          >
            <Text variant="sm" tone="secondary" align="center">
              {copy.switchText}{" "}
              <Text variant="sm" weight="semibold" tone="brand">
                {copy.switchLink}
              </Text>
            </Text>
          </Pressable>

          <View style={[styles.serverBox, { borderColor: c.border }]}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: serverOpen }} onPress={() => setServerOpen((o) => !o)} style={styles.serverHead}>
              <Feather name="server" size={14} color={c.text3} />
              <Text variant="xs" tone="muted" style={styles.flex} numberOfLines={1}>
                {`Server: ${currentServer()}`}
              </Text>
              <Feather name={serverOpen ? "chevron-up" : "chevron-down"} size={16} color={c.text3} />
            </Pressable>
            {serverOpen && (
              <Animated.View entering={enter.up()} exiting={exit.fade()} style={styles.serverBody}>
                <Field
                  label="Server address"
                  icon="link"
                  value={server}
                  onChangeText={(t) => {
                    setServerText(t);
                    setCheck("idle");
                  }}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  hint="Your computer's address on this Wi-Fi, with port 3000, e.g. http://192.168.1.20:3000"
                />
                <View style={styles.serverRow}>
                  <Button size="sm" variant="glass" icon="activity" loading={check === "checking"} onPress={testServer}>
                    Save and test
                  </Button>
                  {check === "ok" && <Text variant="sm" tone="success">Connected to Kunect</Text>}
                  {check === "fail" && <Text variant="sm" tone="danger">Can't reach it</Text>}
                </View>
              </Animated.View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: space[5], gap: space[6], paddingBottom: space[10] },
  hero: { gap: space[4], paddingTop: space[4] },
  poster: { marginTop: space[8], marginBottom: space[2] },
  posterTop: { fontSize: 54, lineHeight: 56, letterSpacing: -2.6, color: "#fff" },
  posterBottom: { fontSize: 82, lineHeight: 84, letterSpacing: -2, marginTop: -6 },
  s1: { position: "absolute", right: 6, top: -30 },
  s2: { position: "absolute", right: 14, bottom: -10 },
  header: { gap: space[1] },
  form: { gap: space[4] },
  switch: { paddingVertical: space[2] },
  serverBox: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, overflow: "hidden", backgroundColor: "rgba(10,9,14,0.5)" },
  serverHead: { flexDirection: "row", alignItems: "center", gap: space[2], padding: space[3] },
  serverBody: { gap: space[3], paddingHorizontal: space[3], paddingBottom: space[3] },
  serverRow: { flexDirection: "row", alignItems: "center", gap: space[3] },
});
