import { Feather } from "@expo/vector-icons";
import { forwardRef, useState, type ComponentRef } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { FONT, radius, space, TAP, useTheme } from "../../lib/theme";
import { Text } from "./Text";

export interface FieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string;
  icon?: keyof typeof Feather.glyphMap;
  /** A password field, with a button to show what was typed. */
  password?: boolean;
}

export type FieldRef = ComponentRef<typeof TextInput>;

export const Field = forwardRef<FieldRef, FieldProps>(function Field({ label, hint, error, icon, password, style, onFocus, onBlur, ...input }, ref) {
  const { c } = useTheme();
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const borderColor = error ? c.danger : focused ? c.brand : c.border;
  return (
    <View style={styles.field}>
      <Text variant="xs" weight="semibold" tone="secondary" caps style={styles.label}>
        {label}
      </Text>
      <View style={[styles.control, { borderColor, backgroundColor: focused ? c.surface2 : c.glass }, focused && { shadowColor: c.brand, shadowOpacity: 0.35, shadowRadius: 12 }]}>
        {icon && <Feather name={icon} size={18} color={focused ? c.brand : c.text3} />}
        <TextInput
          ref={ref}
          {...input}
          secureTextEntry={password && !visible}
          placeholderTextColor={c.text3}
          selectionColor={c.brand}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[styles.input, { color: c.text }, style]}
        />
        {password && (
          <Pressable
            onPress={() => setVisible((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={visible ? "Hide password" : "Show password"}
            hitSlop={10}
          >
            <Feather name={visible ? "eye-off" : "eye"} size={18} color={c.text3} />
          </Pressable>
        )}
      </View>
      {error ? (
        <Text variant="xs" tone="danger">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="xs" tone="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  field: { gap: space[2] },
  control: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: TAP + 12,
    paddingHorizontal: space[5],
    borderRadius: radius.lg,
    borderWidth: 1.5,
    shadowOffset: { width: 0, height: 0 },
  },
  input: { flex: 1, fontFamily: FONT.medium, fontSize: 17, paddingVertical: space[3] },
  label: { marginLeft: space[1] },
});
