// Sign-in and security: change your password, sign out on every phone, and the people you
// blocked. A second mode asks for your password before deleting the account.
import { useEffect, useRef, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { useShake } from "../components/motion/useShake";
import { Avatar } from "../components/ui/Avatar";
import { Button } from "../components/ui/Button";
import { Field, type FieldRef } from "../components/ui/Field";
import { PasswordMeter, strengthOf } from "../components/ui/PasswordMeter";
import { Banner } from "../components/ui/Pieces";
import { Sheet } from "../components/ui/Sheet";
import { Text } from "../components/ui/Text";
import type { KunectActions } from "../hooks/useKunect";
import { enter, exit, layout } from "../lib/motion";
import { c, radius, space } from "../lib/theme";
import type { StateResponse } from "../lib/types";

export type SecurityMode = "security" | "delete";

function Label({ children }: { children: string }) {
  return (
    <Text variant="xs" weight="semibold" tone="secondary" caps>
      {children}
    </Text>
  );
}

function ChangePassword({ state, actions, pending }: { state: StateResponse; actions: KunectActions; pending: string | null }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [error, setError] = useState<string | null>(null);
  const nextRef = useRef<FieldRef>(null);
  const { style: shake, shake: doShake } = useShake();
  const ready = current.length > 0 && strengthOf(next, { email: state.me.email, name: state.me.name }) >= 1;

  async function submit() {
    if (!ready || pending) return;
    setError(null);
    const problem = await actions.changePassword(current, next);
    if (problem) {
      setError(problem);
      doShake();
    } else {
      setCurrent("");
      setNext("");
    }
  }

  return (
    <Animated.View style={[styles.block, shake]} layout={layout()}>
      <Label>change password</Label>
      {error && (
        <Banner tone="danger" icon="alert-circle" key="error">
          {error}
        </Banner>
      )}
      <Field
        label="Current password"
        icon="lock"
        password
        value={current}
        onChangeText={setCurrent}
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="next"
        onSubmitEditing={() => nextRef.current?.focus()}
      />
      <Field
        ref={nextRef}
        label="New password"
        icon="key"
        password
        value={next}
        onChangeText={setNext}
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <PasswordMeter password={next} email={state.me.email} name={state.me.name} />
      <Button variant="primary" block icon="check" loading={pending === "password"} disabled={!ready || (pending !== null && pending !== "password")} onPress={submit}>
        Change password
      </Button>
      <Text variant="xs" tone="muted">
        Every other phone signed in to your account is signed out. This one stays.
      </Text>
    </Animated.View>
  );
}

function Blocked({ state, actions, pending }: { state: StateResponse; actions: KunectActions; pending: string | null }) {
  return (
    <Animated.View style={styles.block} layout={layout()}>
      <Label>blocked</Label>
      {state.blocked.length === 0 ? (
        <Text variant="sm" tone="secondary">
          No one. When you say no to a request, you can also block that person so they can't ask again.
        </Text>
      ) : (
        <>
          {state.blocked.map((p, i) => (
            <Animated.View key={p.id} entering={enter.up(i)} exiting={exit.fade()} layout={layout()} style={[styles.person, { borderColor: c.border }]}>
              <Avatar person={p} size={36} />
              <Text weight="semibold" style={styles.flex} numberOfLines={1}>
                {p.name}
              </Text>
              <Button size="sm" variant="glass" disabled={pending !== null} loading={pending === "unblock"} onPress={() => actions.unblock(p.id)}>
                Unblock
              </Button>
            </Animated.View>
          ))}
          <Text variant="xs" tone="muted">
            They aren't told they were blocked. Unblocking lets them send you a request again.
          </Text>
        </>
      )}
    </Animated.View>
  );
}

function DeleteAccount({ state, actions }: { state: StateResponse; actions: KunectActions }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { style: shake, shake: doShake } = useShake();

  async function submit() {
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    const problem = await actions.deleteAccount(password);
    if (problem) {
      setError(problem);
      setBusy(false);
      doShake();
    }
  }

  return (
    <Animated.View style={[styles.block, shake]} layout={layout()}>
      <Text variant="sm" tone="secondary">
        {state.connection
          ? "Your connection ends and your partner is told. Your account, locations and alerts are deleted. This can't be undone."
          : "Your account and alerts are deleted. This can't be undone."}
      </Text>
      {error && (
        <Banner tone="danger" icon="alert-circle" key="error">
          {error}
        </Banner>
      )}
      <Field
        label="Your password"
        icon="lock"
        password
        value={password}
        onChangeText={setPassword}
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="done"
        onSubmitEditing={submit}
        hint="To make sure it's really you."
      />
      <Button variant="danger" block icon="trash-2" loading={busy} disabled={!password} onPress={submit}>
        Delete my account
      </Button>
    </Animated.View>
  );
}

export function SecuritySheet({
  open,
  mode,
  onClose,
  state,
  actions,
  pending,
}: {
  open: boolean;
  mode: SecurityMode;
  onClose: () => void;
  state: StateResponse;
  actions: KunectActions;
  pending: string | null;
}) {
  // Keep the last mode while the sheet animates away, so its content doesn't swap mid-close.
  const [shown, setShown] = useState(mode);
  useEffect(() => {
    if (open) setShown(mode);
  }, [open, mode]);

  function confirmSignOutAll() {
    Alert.alert("Sign out everywhere?", "Every phone signed in to your account is signed out, this one too. You can sign back in with your password.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out everywhere", style: "destructive", onPress: () => actions.signOutEverywhere() },
    ]);
  }

  return (
    <Sheet open={open} onClose={onClose} title={shown === "delete" ? "Delete account" : "Sign-in and security"}>
      {shown === "delete" ? (
        <DeleteAccount state={state} actions={actions} />
      ) : (
        <View style={styles.stack}>
          <ChangePassword state={state} actions={actions} pending={pending} />
          <View style={[styles.rule, { backgroundColor: c.border }]} />
          <View style={styles.block}>
            <Label>your phones</Label>
            <Text variant="sm" tone="secondary">
              {`Signed in as ${state.me.email}. Lost a phone, or signed in somewhere you shouldn't stay? Sign out everywhere.`}
            </Text>
            <Button variant="glass" block icon="log-out" loading={pending === "signout-all"} disabled={pending !== null} onPress={confirmSignOutAll}>
              Sign out everywhere
            </Button>
          </View>
          <View style={[styles.rule, { backgroundColor: c.border }]} />
          <Blocked state={state} actions={actions} pending={pending} />
        </View>
      )}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: space[6] },
  block: { gap: space[3] },
  rule: { height: StyleSheet.hairlineWidth },
  person: { flexDirection: "row", alignItems: "center", gap: space[3], padding: space[3], borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
});
