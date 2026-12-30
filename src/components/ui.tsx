import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore } from '../store';
import { STAGE_LABEL, type Stage } from '../domain/types';
import { color, font, radius, space, stageTint, TOUCH } from '../theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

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

export function ScrollScreen({ children, header = true, footer }: { children: ReactNode; header?: boolean; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    // iOS moves the scroll view by itself (automaticallyAdjustKeyboardInsets). Android needs this wrapper.
    <KeyboardAvoidingView style={s.screen} behavior="padding" enabled={Platform.OS === 'android'} keyboardVerticalOffset={header ? insets.top + 64 : 0}>
      <StorageBanner />
      <ScrollView
        contentContainerStyle={{ padding: space.l, paddingTop: header ? space.s : insets.top + space.m, paddingBottom: footer ? space.xl : insets.bottom + space.xxl }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {children}
      </ScrollView>
      {footer ? <View style={[s.footer, { paddingBottom: insets.bottom + space.m }]}>{footer}</View> : null}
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
  icon?: IconName;
};

export function Button({ label, onPress, kind = 'secondary', disabled, testID, accessibilityLabel, selected, icon }: ButtonProps) {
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
      {icon ? <Ionicons name={icon} size={20} color={filled ? color.surface : color.ink} /> : null}
      <Text style={[s.buttonText, filled && { color: color.surface }, kind === 'plain' && s.plainText]}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, disabled, tint = color.ink, testID }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; tint?: string; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.iconButton, pressed && { backgroundColor: color.mist }, disabled && { opacity: 0.3 }]}
    >
      <Ionicons name={icon} size={22} color={tint} />
    </Pressable>
  );
}

export function StageBadge({ stage }: { stage: Stage }) {
  const tint = stageTint[stage];
  return (
    <View style={[s.badge, { backgroundColor: tint.bg }]}>
      <Text style={[s.badgeText, { color: tint.fg }]}>{STAGE_LABEL[stage]}</Text>
    </View>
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
  bannerText: { fontFamily: font.semi, color: color.surface, fontSize: 14, lineHeight: 20 },
  h1: { fontFamily: font.display, fontSize: 30, lineHeight: 36, letterSpacing: -0.4, color: color.ink },
  h2: { fontFamily: font.bold, fontSize: 18, lineHeight: 25, color: color.ink },
  body: { fontFamily: font.regular, fontSize: 16, lineHeight: 24, color: color.ink },
  strong: { fontFamily: font.semi, fontSize: 16, lineHeight: 23, color: color.ink },
  small: { fontFamily: font.regular, fontSize: 14, lineHeight: 20, color: color.muted },
  label: { fontFamily: font.semi, fontSize: 15, lineHeight: 21, color: color.ink },
  error: { fontFamily: font.semi, fontSize: 14, lineHeight: 20, color: color.danger },
  ok: { fontFamily: font.semi, fontSize: 14, lineHeight: 20, color: color.positive },
  section: { marginTop: space.xl, gap: space.s + 2 },
  /** One surface that holds rows; the rows are divided by lines. */
  surface: { backgroundColor: color.surface, borderRadius: radius.l, overflow: 'hidden' },
  card: { backgroundColor: color.surface, borderRadius: radius.l, padding: space.l, gap: space.m },
  divider: { borderTopWidth: 1, borderTopColor: color.line },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  footer: { paddingHorizontal: space.l, paddingTop: space.m, backgroundColor: color.surface, borderTopWidth: 1, borderTopColor: color.line },
  button: { minHeight: 52, flexDirection: 'row', gap: space.s, paddingHorizontal: space.xl - 4, paddingVertical: space.m, borderRadius: radius.m, alignItems: 'center', justifyContent: 'center' },
  outline: { backgroundColor: color.surface, borderWidth: 1.5, borderColor: color.line },
  plain: { paddingHorizontal: space.s, minHeight: TOUCH },
  plainText: { fontSize: 15 },
  buttonText: { fontFamily: font.semi, fontSize: 16, lineHeight: 22, color: color.ink, textAlign: 'center', flexShrink: 1 },
  iconButton: { width: TOUCH, height: TOUCH, borderRadius: TOUCH / 2, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
  badge: { alignSelf: 'flex-start', borderRadius: 7, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontFamily: font.semi, fontSize: 13, lineHeight: 18 },
  chip: { minHeight: 44, minWidth: TOUCH, paddingHorizontal: space.l, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill, backgroundColor: color.mist },
  chipOn: { backgroundColor: color.ink },
  chipText: { fontFamily: font.semi, fontSize: 15, lineHeight: 21, color: color.ink },
  field: { gap: 6 },
  input: { fontFamily: font.regular, minHeight: 54, borderWidth: 1.5, borderColor: color.line, borderRadius: radius.m, backgroundColor: color.surface, paddingHorizontal: space.l, paddingVertical: space.m, fontSize: 16, color: color.ink },
  multiline: { minHeight: 120, textAlignVertical: 'top' },
  confirm: { gap: space.m },
});
