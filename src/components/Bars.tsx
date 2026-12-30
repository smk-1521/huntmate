import { Pressable, StyleSheet, Text, View } from 'react-native';
import { color, font } from '../theme';

/** The app's mark: silence growing until a follow-up is due. */
export function Logo({ size = 40, light = false }: { size?: number; light?: boolean }) {
  const plain = light ? color.onDark : color.ink;
  return (
    <View style={{ height: size, flexDirection: 'row', alignItems: 'flex-end', gap: size * 0.09 }} accessible={false} importantForAccessibility="no-hide-descendants">
      {[0.32, 0.5, 0.7, 1].map((h, i) => (
        <View key={h} style={{ width: size * (i === 3 ? 0.26 : 0.17), height: size * h, borderRadius: size * 0.06, backgroundColor: i === 3 ? color.due : plain }} />
      ))}
    </View>
  );
}

export type Bar = { id: string; label: string; days: number; due: boolean };

/** One bar for each company that owes a reply. Taller means quieter. Marigold means it is time to write. */
export function QuietBars({ bars, height = 132, onPress }: { bars: Bar[]; height?: number; onPress?: (id: string) => void }) {
  const longest = Math.max(7, ...bars.map((b) => b.days));
  return (
    <View style={[q.row, { height: height + 22 }]}>
      {bars.map((b) => (
        <Pressable
          key={b.id}
          disabled={!onPress}
          onPress={() => onPress?.(b.id)}
          accessibilityRole={onPress ? 'button' : undefined}
          accessibilityLabel={`${b.label}: ${b.days} days quiet${b.due ? ', follow-up due' : ''}`}
          style={({ pressed }) => [q.slot, pressed && { opacity: 0.7 }]}
        >
          <Text style={[q.days, b.due && { color: color.due }]} maxFontSizeMultiplier={1.1} numberOfLines={1}>
            {b.days}
          </Text>
          <View style={{ width: '100%', maxWidth: 34, height: Math.max(8, (b.days / longest) * height), borderRadius: 7, backgroundColor: b.due ? color.due : color.onDark }} />
        </Pressable>
      ))}
    </View>
  );
}

const q = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 7 },
  slot: { flex: 1, maxWidth: 40, alignItems: 'center', justifyContent: 'flex-end', gap: 4, height: '100%' },
  days: { fontFamily: font.semi, fontSize: 12, lineHeight: 16, color: color.onDarkMuted, fontVariant: ['tabular-nums'] },
});
