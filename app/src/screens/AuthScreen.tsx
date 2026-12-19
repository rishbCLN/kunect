// Sign in or create an account. Also where you point the app at your computer's server.
//
// It's the frame the intro lands on: the same masthead as home (the intro's wordmark flies into
// it), the same two people and colours, now living on the page. Then the form, built to the
// habits people know from the apps they use every day:
// - one switch between "Sign in" and "Create account", with a liquid thumb;
// - fields that password managers and the phone's autofill understand (username, current and
//   new password), Return moving to the next field, and a strength meter on new passwords;
// - one clear error at a time, and when the server says to wait (too many tries) the button
//   counts down instead of letting you hammer it;
// - the server address tucked into a status chip in the top bar, with a live dot.
import { Feather } from "@expo/vector-icons";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type LayoutRectangle } from "react-native";
import Animated, { Easing, interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSpring, withTiming } from "react-native-reanimated";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Float } from "../components/motion/Float";
import { useLiquidRect } from "../components/motion/useLiquidRect";
import { useShake } from "../components/motion/useShake";
import { Avatar } from "../components/ui/Avatar";
import { Button } from "../components/ui/Button";
import { Field, type FieldRef } from "../components/ui/Field";
import { GradientText } from "../components/ui/GradientText";
import { Wordmark } from "../components/ui/Logo";
import { PasswordMeter } from "../components/ui/PasswordMeter";
import { Banner } from "../components/ui/Pieces";
import { Sheet } from "../components/ui/Sheet";
import { Text } from "../components/ui/Text";
import { Aura, Grain } from "../components/ui/Texture";
import { api, ApiError, currentServer, saveToken, setServer } from "../lib/api";
import { storage } from "../lib/storage";
import { enter, exit, haptic, layout, springs } from "../lib/motion";
import { BRAND, c, DUO, MASTHEAD, radius, space, VIBE } from "../lib/theme";

type Mode = "login" | "signup";

/** Set once this phone has signed in, so after signing out it opens on "Sign in", not "Create account". */
const RETURNING = "kunect.returning";

const COPY = {
  login: { button: "Sign in" },
  signup: { button: "Create account" },
} as const;

/* ----------------------------------------------------------------- the two people */

/**
 * The intro's two people, resting where the intro first put them: one lower left, one upper
 * right, with a request on its way between them. They breathe and drift so the page is alive.
 */
function Duo({ width }: { width: number }) {
  const reduced = useReducedMotion();
  const size = Math.min(76, width * 0.19);
  const h = size * 2.2;
  const t = useSharedValue(0);
  useEffect(() => {
    if (!reduced) t.value = withRepeat(withTiming(1, { duration: 2200, easing: Easing.inOut(Easing.cubic) }), -1, false);
  }, [reduced, t]);
  // From the lower avatar's edge to the upper one's, along the diagonal.
  const A = { x: width * 0.2, y: h - size * 0.62 };
  const B = { x: width * 0.78, y: size * 0.62 };
  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const len = Math.hypot(dx, dy);
  const gapA = size * 0.62;
  const start = { x: A.x + (dx / len) * gapA, y: A.y + (dy / len) * gapA };
  const run = len - gapA * 2;
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const heart = useAnimatedStyle(() => {
    const x = t.value;
    const e = x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
    return {
      opacity: reduced ? 0 : Math.min(1, x * 8, (1 - x) * 8),
      transform: [{ translateX: start.x + (dx / len) * run * e - 12 }, { translateY: start.y + (dy / len) * run * e - 14 - Math.sin(Math.PI * x) * 10 }, { scale: 0.8 + 0.35 * Math.sin(Math.PI * x) }],
    };
  });
  return (
    <View style={{ height: h }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[styles.dash, { left: start.x, top: start.y, width: run, transform: [{ rotate: `${angle}deg` }] }]} />
      <Animated.Text style={[styles.abs, styles.heart, heart]}>💗</Animated.Text>
      <Float seed={2} amount={5} sway={3} style={[styles.abs, { left: A.x - size / 2, top: A.y - size / 2 }]} entering={enter.pop(0, 140)}>
        <Avatar person={DUO[0]} size={size} ring="live" />
      </Float>
      <Float seed={7} amount={6} sway={-3} style={[styles.abs, { left: B.x - size / 2, top: B.y - size / 2 }]} entering={enter.pop(1, 200)}>
        <Avatar person={DUO[1]} size={size} ring="live" />
      </Float>
    </View>
  );
}

/* ----------------------------------------------------------------- mode switch */

/** "Sign in | Create account", with a white thumb that travels like a drop of liquid. */
function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const [boxes, setBoxes] = useState<Partial<Record<Mode, LayoutRectangle>>>({});
  const thumb = useLiquidRect(boxes[mode]);
  const on = useSharedValue(mode === "login" ? 0 : 1);
  useEffect(() => {
    on.value = withSpring(mode === "login" ? 0 : 1, springs.snappy);
  }, [mode, on]);
  // Each label crosses from muted to dark as the thumb arrives under it.
  const loginLabel = useAnimatedStyle(() => ({ color: interpolateColor(on.value, [0, 1], ["#16131C", c.text2]) }));
  const signupLabel = useAnimatedStyle(() => ({ color: interpolateColor(1 - on.value, [0, 1], ["#16131C", c.text2]) }));
  return (
    <View style={[styles.switch, { backgroundColor: c.glass, borderColor: c.border }]} accessibilityRole="tablist">
      <Animated.View style={[styles.thumb, thumb.style]} pointerEvents="none" />
      {(["login", "signup"] as const).map((m) => (
        <Pressable
          key={m}
          accessibilityRole="tab"
          accessibilityState={{ selected: mode === m }}
          onLayout={(e) => {
            const r = e.nativeEvent.layout;
            setBoxes((b) => ({ ...b, [m]: r }));
          }}
          onPress={() => {
            if (m !== mode) {
              haptic.select();
              onChange(m);
            }
          }}
          style={styles.switchOption}
        >
          <Animated.Text style={[styles.switchText, m === "login" ? loginLabel : signupLabel]}>{m === "login" ? "Sign in" : "Create account"}</Animated.Text>
        </Pressable>
      ))}
    </View>
  );
}

/* ----------------------------------------------------------------- server */

type Check = "checking" | "ok" | "fail";

function useServerCheck() {
  const [check, setCheck] = useState<Check>("checking");
  const run = useCallback(async () => {
    setCheck("checking");
    try {
      const res = await api<{ service?: string }>("/");
      setCheck(res.service === "kunect-api" ? "ok" : "fail");
    } catch {
      setCheck("fail");
    }
  }, []);
  useEffect(() => {
    run();
  }, [run]);
  return { check, run };
}

/** The live dot: lime when the server answers, red when it doesn't, breathing while it asks. */
function StatusDot({ check }: { check: Check }) {
  const reduced = useReducedMotion();
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = check === "checking" && !reduced ? withRepeat(withTiming(0.3, { duration: 600 }), -1, true) : withTiming(1);
  }, [check, pulse, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: pulse.value }));
  const color = check === "ok" ? c.lime : check === "fail" ? c.danger : c.text3;
  return <Animated.View style={[styles.statusDot, { backgroundColor: color, shadowColor: color }, style]} />;
}

function ServerSheet({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const [value, setValue] = useState(currentServer());
  const [check, setCheck] = useState<"idle" | Check>("idle");
  useEffect(() => {
    if (open) {
      setValue(currentServer());
      setCheck("idle");
    }
  }, [open]);
  async function test() {
    const s = await setServer(value);
    setValue(s);
    setCheck("checking");
    try {
      const res = await api<{ service?: string }>("/");
      setCheck(res.service === "kunect-api" ? "ok" : "fail");
    } catch {
      setCheck("fail");
    }
    onSaved();
  }
  return (
    <Sheet open={open} onClose={onClose} title="Server">
      <View style={styles.sheetBody}>
        <Text variant="sm" tone="secondary">
          Kunect talks to the server running on your computer. Use the computer's address on this Wi-Fi, with port 3000.
        </Text>
        <Field
          label="Server address"
          icon="link"
          value={value}
          onChangeText={(t) => {
            setValue(t);
            setCheck("idle");
          }}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          onSubmitEditing={test}
          hint="For example http://192.168.1.20:3000"
        />
        <View style={styles.serverRow}>
          <Button size="sm" variant="glass" icon="activity" loading={check === "checking"} onPress={test}>
            Save and test
          </Button>
          {check === "ok" && <Text variant="sm" tone="success">Connected to Kunect</Text>}
          {check === "fail" && <Text variant="sm" tone="danger">Can't reach it</Text>}
        </View>
      </View>
    </Sheet>
  );
}

/* ----------------------------------------------------------------- screen */

export function AuthScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [mode, setMode] = useState<Mode>("signup");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** When the server said to try again (rate limit), as a phone timestamp. */
  const [waitUntil, setWaitUntil] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [serverOpen, setServerOpen] = useState(false);
  const server = useServerCheck();
  const emailRef = useRef<FieldRef>(null);
  const passwordRef = useRef<FieldRef>(null);
  const { style: shake, shake: doShake } = useShake();
  const copy = COPY[mode];

  useEffect(() => {
    storage
      .get(RETURNING)
      .then((v) => v && setMode("login"))
      .catch(() => {});
  }, []);

  // The countdown ticks once a second while the server has asked us to wait.
  useEffect(() => {
    if (!waitUntil) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= waitUntil) {
        setWaitUntil(null);
        setError(null);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [waitUntil]);
  const waitLeft = waitUntil ? Math.max(0, Math.ceil((waitUntil - now) / 1000)) : 0;
  const waitLabel = `Try again in ${Math.floor(waitLeft / 60)}:${String(waitLeft % 60).padStart(2, "0")}`;

  const filled = (mode === "signup" ? name.trim().length > 0 : true) && email.trim().length > 0 && password.length > 0;

  async function submit() {
    if (busy || waitUntil) return;
    if (!filled) {
      setError(mode === "signup" ? "Fill in your name, email and a password." : "Enter your email and password.");
      doShake();
      haptic.error();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const body = mode === "signup" ? { name, email, password } : { email, password };
      const res = await api<{ token: string }>(`/api/auth/${mode}`, body);
      await saveToken(res.token);
      storage.set(RETURNING, "1").catch(() => {});
      haptic.success();
      onSignedIn();
    } catch (err) {
      setError((err as Error).message);
      if (err instanceof ApiError && err.status === 429 && typeof err.data.retryAfter === "number") {
        setNow(Date.now());
        setWaitUntil(Date.now() + err.data.retryAfter * 1000);
      }
      if (err instanceof ApiError && err.status === 0) server.run();
      setBusy(false);
      doShake();
      haptic.error();
    }
  }

  function switchMode(m: Mode) {
    setMode(m);
    setError(null);
  }

  function forgot() {
    Alert.alert(
      "Forgot your password?",
      "This Kunect server can't send reset emails yet. If you're still signed in on another phone, change it there: Profile, then Sign-in and security. Otherwise, make a new account.",
      [{ text: "OK" }],
    );
  }

  const sunset = VIBE[DUO[0].vibe];
  const lagoon = VIBE[DUO[1].vibe];
  const serverText = server.check === "ok" ? "Server" : server.check === "fail" ? "Offline" : "Server";

  return (
    <SafeAreaView edges={["bottom"]} style={[styles.flex, { backgroundColor: c.bg }]}>
      {/* The intro's last frame, held: each person's colour glowing in from their side. */}
      <Aura
        blobs={[
          { x: 0.0, y: 0.34, r: 0.55, color: sunset.to, opacity: 0.5 },
          { x: 1.0, y: 0.08, r: 0.55, color: lagoon.to, opacity: 0.55 },
          { x: 0.55, y: 0.2, r: 0.4, color: BRAND.magenta, opacity: 0.22 },
        ]}
      />
      <Grain opacity={0.45} />

      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={[styles.content, { paddingTop: insets.top }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {/* The masthead, laid out like home's top bar, so the intro's wordmark lands exactly here. */}
          <View style={styles.mastheadRow}>
            <Wordmark size={MASTHEAD.mark} masthead />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Server: ${currentServer()}. ${server.check === "ok" ? "Connected" : server.check === "fail" ? "Can't reach it" : "Checking"}. Change it.`}
              onPress={() => setServerOpen(true)}
              hitSlop={8}
              style={[styles.serverChip, { borderColor: server.check === "fail" ? c.danger : c.border }]}
            >
              <StatusDot check={server.check} />
              <Text variant="xs" weight="semibold" tone={server.check === "fail" ? "danger" : "secondary"}>
                {serverText}
              </Text>
              <Feather name="chevron-down" size={14} color={c.text3} />
            </Pressable>
          </View>

          <View style={styles.hero}>
            <Duo width={width - space[5] * 2} />
            <View style={styles.poster}>
              <Animated.View entering={enter.up(0, 80)}>
                <Text weight="heavy" style={styles.posterTop} accessibilityRole="header">
                  stay close,
                </Text>
              </Animated.View>
              <Animated.View entering={enter.up(1, 100)}>
                <GradientText serif style={styles.posterBottom} colors={["#FFFFFF", "#FFC2DE", "#C9B6FF"]}>
                  by choice
                </GradientText>
              </Animated.View>
            </View>
            <Animated.View entering={enter.fade(300)}>
              <Text variant="md" weight="medium" tone="secondary">
                Location sharing for two. Only when you both say yes, and either of you can stop.
              </Text>
            </Animated.View>
          </View>

          <Animated.View entering={enter.up(2, 220)} style={styles.formBlock}>
            <ModeSwitch mode={mode} onChange={switchMode} />

            <Animated.View style={[styles.form, shake]} layout={layout()}>
              {error && (
                <Banner tone="danger" icon={waitUntil ? "clock" : "alert-circle"} key="error">
                  {error}
                </Banner>
              )}
              {mode === "signup" && (
                <Animated.View entering={enter.up()} exiting={exit.fade()} key="name">
                  <Field
                    label="Your name"
                    icon="user"
                    value={name}
                    onChangeText={setName}
                    maxLength={40}
                    autoComplete="name"
                    textContentType="name"
                    returnKeyType="next"
                    onSubmitEditing={() => emailRef.current?.focus()}
                    hint="Your partner sees this name."
                  />
                </Animated.View>
              )}
              <Animated.View layout={layout()}>
                <Field
                  ref={emailRef}
                  label="Email"
                  icon="mail"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete={mode === "login" ? "username" : "email"}
                  textContentType="username"
                  returnKeyType="next"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                />
              </Animated.View>
              <Animated.View layout={layout()} style={styles.passwordBlock}>
                <Field
                  ref={passwordRef}
                  label="Password"
                  icon="lock"
                  password
                  value={password}
                  onChangeText={setPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete={mode === "login" ? "current-password" : "new-password"}
                  textContentType={mode === "login" ? "password" : "newPassword"}
                  passwordRules="minlength: 8;"
                  returnKeyType="go"
                  onSubmitEditing={submit}
                />
                {mode === "signup" ? (
                  <Animated.View entering={enter.fade()} exiting={exit.fade()} key="meter">
                    <PasswordMeter password={password} email={email} name={name} />
                  </Animated.View>
                ) : (
                  <Animated.View entering={enter.fade()} exiting={exit.fade()} key="forgot" style={styles.forgotRow}>
                    <Pressable accessibilityRole="button" onPress={forgot} hitSlop={10}>
                      <Text variant="sm" weight="semibold" tone="brand">
                        Forgot password?
                      </Text>
                    </Pressable>
                  </Animated.View>
                )}
              </Animated.View>
              <Animated.View layout={layout()}>
                <Button variant="primary" size="lg" block iconRight={waitUntil ? undefined : "arrow-right"} icon={waitUntil ? "clock" : undefined} loading={busy} disabled={!!waitUntil} onPress={submit}>
                  {waitUntil ? waitLabel : copy.button}
                </Button>
              </Animated.View>
            </Animated.View>
          </Animated.View>

          <Animated.View entering={enter.fade(520)} style={styles.promise}>
            <Feather name="lock" size={13} color={c.text3} />
            <Text variant="xs" tone="muted" align="center">
              Nothing is shared until you and your person both say yes.
            </Text>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>

      <ServerSheet open={serverOpen} onClose={() => setServerOpen(false)} onSaved={server.run} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  abs: { position: "absolute", left: 0, top: 0 },
  mastheadRow: { height: MASTHEAD.height, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: -space[4] },
  serverChip: { flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingLeft: space[3], paddingRight: space[2], borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth, backgroundColor: "rgba(10,9,14,0.45)" },
  statusDot: { width: 7, height: 7, borderRadius: 4, shadowOpacity: 0.9, shadowRadius: 4, shadowOffset: { width: 0, height: 0 } },
  content: { paddingHorizontal: MASTHEAD.left, paddingBottom: space[8], gap: space[7] },
  hero: { gap: space[3] },
  dash: { position: "absolute", height: 0, borderTopWidth: 2, borderStyle: "dashed", borderColor: "rgba(255,255,255,0.35)", transformOrigin: "left center" },
  heart: { fontSize: 22 },
  poster: { marginTop: space[2] },
  posterTop: { fontSize: 50, lineHeight: 52, letterSpacing: -2.4, color: "#fff" },
  posterBottom: { fontSize: 76, lineHeight: 80, letterSpacing: -2, marginTop: -6 },
  formBlock: { gap: space[5] },
  switch: { flexDirection: "row", height: 48, borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth, padding: 4 },
  thumb: { position: "absolute", borderRadius: radius.full, backgroundColor: "rgba(255,255,255,0.94)", shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  switchOption: { flex: 1, alignItems: "center", justifyContent: "center", borderRadius: radius.full },
  switchText: { fontFamily: "BricolageGrotesque_700Bold", fontSize: 15 },
  form: { gap: space[4] },
  passwordBlock: { gap: space[3] },
  forgotRow: { alignItems: "flex-end" },
  promise: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  sheetBody: { gap: space[4] },
  serverRow: { flexDirection: "row", alignItems: "center", gap: space[3] },
});
