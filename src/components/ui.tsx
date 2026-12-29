import { useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store';
import { color, radius, space, TOUCH } from '../theme';

/** Shown on every screen while saved data cannot be read or written. */
export function StorageBanner() {
  const { storageError } = useStore();
  if (!storageError) return null;
  return (
    <View style={s.banner} accessibilityRole="alert">
      <Text style={s.bannerText}>{storageError}</Text>
    </View>
  );
}

export function ScrollScreen({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    // iOS moves the scroll view by itself (automaticallyAdjustKeyboardInsets). Android needs this wrapper.
    <KeyboardAvoidingView style={s.screen} behavior="padding" enabled={Platform.OS === 'android'} keyboardVerticalOffset={insets.top + 64}>
      <StorageBanner />
      <ScrollView
        contentContainerStyle={{ padding: space.l, paddingBottom: insets.bottom + space.xxl }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'plain';
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  selected?: boolean;
};

export function Button({ label, onPress, kind = 'secondary', disabled, testID, accessibilityLabel, selected }: ButtonProps) {
  const filled = kind === 'primary' || kind === 'danger' || selected;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.button,
        kind === 'plain' ? s.plain : s.outline,
        filled && { backgroundColor: kind === 'danger' ? color.danger : color.ink, borderColor: kind === 'danger' ? color.danger : color.ink },
        pressed && s.pressed,
        disabled && s.disabled,
      ]}
    >
      <Text style={[s.buttonText, filled && { color: color.surface }, kind === 'plain' && s.plainText]}>{label}</Text>
    </Pressable>
  );
}

export function Chip({ label, selected, onPress, accessibilityLabel }: { label: string; selected?: boolean; onPress: () => void; accessibilityLabel?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ pressed }) => [s.chip, selected && s.chipOn, pressed && s.pressed]}
    >
      <Text style={[s.chipText, selected && { color: color.surface }]}>{label}</Text>
    </Pressable>
  );
}

type FieldProps = TextInputProps & { label: string; hint?: string; error?: string };

export function Field({ label, hint, error, style, ...rest }: FieldProps) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      {hint ? <Text style={s.small}>{hint}</Text> : null}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={color.muted}
        style={[s.input, rest.multiline && s.multiline, error ? { borderColor: color.danger } : null, style]}
        {...rest}
      />
      <ErrorText>{error}</ErrorText>
    </View>
  );
}

export function ErrorText({ children }: { children?: string | null }) {
  return children ? (
    <Text style={s.error} accessibilityLiveRegion="polite">
      {children}
    </Text>
  ) : null;
}

/** Two steps on the page itself, because system alerts do not work on the web. */
export function ConfirmButton({ label, question, confirmLabel, onConfirm }: { label: string; question: string; confirmLabel: string; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <Button label={label} onPress={() => setAsking(true)} />;
  return (
    <View style={s.confirm}>
      <Text style={s.body} accessibilityLiveRegion="polite">
        {question}
      </Text>
      <View style={s.wrap}>
        <Button
          label={confirmLabel}
          kind="danger"
          onPress={() => {
            setAsking(false);
            onConfirm();
          }}
        />
        <Button label="Cancel" onPress={() => setAsking(false)} />
      </View>
    </View>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={s.section}>
      <Text style={s.h2} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  banner: { backgroundColor: color.danger, paddingHorizontal: space.l, paddingVertical: space.m },
  bannerText: { color: color.surface, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  h1: { fontSize: 28, lineHeight: 34, fontWeight: '800', color: color.ink },
  h2: { fontSize: 17, lineHeight: 24, fontWeight: '800', color: color.ink },
  body: { fontSize: 16, lineHeight: 23, color: color.ink },
  strong: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: color.ink },
  small: { fontSize: 14, lineHeight: 20, color: color.muted },
  label: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: color.ink },
  error: { fontSize: 14, lineHeight: 20, color: color.danger, fontWeight: '600' },
  ok: { fontSize: 14, lineHeight: 20, color: color.positive, fontWeight: '600' },
  section: { marginTop: space.xl, gap: space.s },
  /** One surface that holds rows; the rows are divided by lines. */
  surface: { backgroundColor: color.surface, borderRadius: radius.m, borderWidth: 1, borderColor: color.line, overflow: 'hidden' },
  divider: { borderTopWidth: 1, borderTopColor: color.line },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  button: { minHeight: TOUCH, paddingHorizontal: space.l, paddingVertical: space.m, borderRadius: radius.s, alignItems: 'center', justifyContent: 'center' },
  outline: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.muted },
  plain: { paddingHorizontal: space.xs },
  plainText: { textDecorationLine: 'underline' },
  buttonText: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: color.ink, textAlign: 'center' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.45 },
  chip: { minHeight: TOUCH, minWidth: TOUCH, paddingHorizontal: 14, justifyContent: 'center', borderRadius: radius.s, borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  chipOn: { backgroundColor: color.ink, borderColor: color.ink },
  chipText: { fontSize: 15, lineHeight: 21, fontWeight: '600', color: color.ink },
  field: { gap: space.xs + 2 },
  input: { minHeight: TOUCH, borderWidth: 1, borderColor: color.muted, borderRadius: radius.s, backgroundColor: color.surface, paddingHorizontal: space.m, paddingVertical: space.m, fontSize: 16, color: color.ink },
  multiline: { minHeight: 120, textAlignVertical: 'top' },
  confirm: { gap: space.m, borderLeftWidth: 3, borderLeftColor: color.danger, paddingLeft: space.m },
});
