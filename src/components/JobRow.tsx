import { Pressable, StyleSheet, Text, View } from 'react-native';
import { STAGE_LABEL, type Application } from '../domain/types';
import { color, space, TOUCH } from '../theme';
import { s } from './ui';

type Props = { app: Application; days?: number | null; due?: boolean; note?: string; first?: boolean; onPress: () => void };

/** The number of silent days leads the row. Only a due follow-up gets the marigold block. */
export function JobRow({ app, days, due, note, first, onPress }: Props) {
  const hasDays = days !== undefined && days !== null;
  const unit = days === 1 ? 'day quiet' : 'days quiet';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[app.company, app.role, STAGE_LABEL[app.stage], hasDays ? `${days} ${unit}` : '', due ? 'follow-up due' : '', note ?? ''].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [r.row, !first && s.divider, pressed && { backgroundColor: color.bg }]}
    >
      {hasDays ? (
        <View style={[r.days, due && r.daysDue]}>
          <Text style={[r.number, due && r.numberDue]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2}>
            {days}
          </Text>
          <Text style={[r.unit, due && { color: color.ink }]} maxFontSizeMultiplier={1.2}>
            {unit}
          </Text>
        </View>
      ) : null}
      <View style={r.text}>
        <Text style={due ? r.companyDue : s.strong} numberOfLines={3}>
          {app.company}
        </Text>
        <Text style={r.role} numberOfLines={2}>
          {app.role}
        </Text>
        <Text style={s.small}>{note ? `${STAGE_LABEL[app.stage]}, ${note}` : STAGE_LABEL[app.stage]}</Text>
      </View>
    </Pressable>
  );
}

const r = StyleSheet.create({
  row: { flexDirection: 'row', minHeight: TOUCH + space.l, backgroundColor: color.surface },
  days: { width: 88, alignItems: 'center', justifyContent: 'center', paddingVertical: space.m, paddingHorizontal: space.xs },
  daysDue: { backgroundColor: color.due },
  number: { fontSize: 24, lineHeight: 30, fontWeight: '600', color: color.muted, fontVariant: ['tabular-nums'] },
  numberDue: { fontSize: 44, lineHeight: 50, fontWeight: '800', color: color.ink },
  unit: { fontSize: 13, lineHeight: 17, color: color.muted },
  text: { flex: 1, minWidth: 0, paddingVertical: space.m, paddingHorizontal: space.l, justifyContent: 'center', gap: 2 },
  companyDue: { fontSize: 18, lineHeight: 24, fontWeight: '800', color: color.ink },
  role: { fontSize: 15, lineHeight: 21, color: color.ink },
});
