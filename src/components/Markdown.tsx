import { Linking, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { inlineText, parseMarkdown, type Block, type Inline } from '../domain/markdown';
import { color, font, radius, space } from '../theme';
import { s } from './ui';

const open = (url: string) => void Linking.openURL(url).catch(() => undefined);

function Line({ parts, style }: { parts: Inline[]; style?: StyleProp<TextStyle> }) {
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

function Table({ head, rows }: Extract<Block, { kind: 'table' }>) {
  const longest = (c: number) => Math.max(...[head, ...rows].flatMap((r) => inlineText(r[c]).split('\n').map((t) => t.length)));
  const widths = head.map((_, c) => Math.min(190, Math.max(84, longest(c) * 8.5 + space.m * 2)));
  return (
    <ScrollView horizontal style={m.table}>
      <View>
        {[head, ...rows].map((r, i) => (
          <View key={i} style={[{ flexDirection: 'row' }, i ? s.divider : { backgroundColor: color.mist }]}>
            {r.map((c, j) => (
              <View key={j} style={{ width: widths[j], paddingHorizontal: space.m, paddingVertical: space.s + 2 }}>
                <Line parts={c} style={[{ fontSize: 15, lineHeight: 21 }, i === 0 && { fontFamily: font.semi }]} />
              </View>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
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
        ) : b.kind === 'table' ? (
          <Table key={i} {...b} />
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
  table: { flexGrow: 0, alignSelf: 'flex-start', maxWidth: '100%', borderRadius: radius.m, borderWidth: 1, borderColor: color.line, backgroundColor: color.surface },
  codeText: { fontFamily: 'monospace', fontSize: 13, lineHeight: 19, color: color.onDark },
});
