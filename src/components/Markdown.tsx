import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { parseMarkdown, type Inline } from '../domain/markdown';
import { color, font, radius, space } from '../theme';
import { s } from './ui';

const open = (url: string) => void Linking.openURL(url).catch(() => undefined);

function Line({ parts, style }: { parts: Inline[]; style?: object }) {
  return (
    <Text style={[s.body, style]} selectable>
      {parts.map((p, i) => (
        <Text
          key={i}
          style={[p.bold && { fontFamily: font.bold }, p.code && m.inlineCode, p.url ? m.link : null]}
          {...(p.url ? { onPress: () => open(p.url!), accessibilityRole: 'link' as const } : {})}
        >
          {p.text}
        </Text>
      ))}
    </Text>
  );
}

export function Markdown({ text }: { text: string }) {
  return (
    <View style={{ gap: space.s }}>
      {parseMarkdown(text).map((b, i) =>
        b.kind === 'code' ? (
          <ScrollView key={i} horizontal style={m.code} contentContainerStyle={{ padding: space.m }}>
            <Text style={m.codeText} selectable>
              {b.text}
            </Text>
          </ScrollView>
        ) : b.kind === 'item' ? (
          <View key={i} style={{ flexDirection: 'row', gap: space.s }}>
            <Text style={[s.body, { minWidth: 14, color: color.muted }]}>{b.marker}</Text>
            <Line parts={b.inline} style={{ flex: 1 }} />
          </View>
        ) : (
          <Line key={i} parts={b.inline} style={b.kind === 'heading' ? { fontFamily: font.bold, marginTop: space.xs } : undefined} />
        ),
      )}
    </View>
  );
}

const m = StyleSheet.create({
  link: { color: '#1E4C80', textDecorationLine: 'underline' },
  inlineCode: { fontFamily: 'monospace', fontSize: 14, backgroundColor: color.mist },
  code: { backgroundColor: color.ink, borderRadius: radius.m, flexGrow: 0 },
  codeText: { fontFamily: 'monospace', fontSize: 13, lineHeight: 19, color: color.onDark },
});
