import { Pressable, StyleSheet, Text, View } from 'react-native';
import { WAIT_DAYS } from '../domain/followups';
import { STAGE_LABEL, type Application } from '../domain/types';
import { color, font, space, stageTint } from '../theme';
import { s, StageBadge } from './ui';

type Props = { app: Application; days?: number | null; due?: boolean; note?: string; first?: boolean; onPress: () => void };

/** "Banyan Business Solutions" becomes BB. */
export function initials(company: string): string {
  const words = company.replace(/[^\p{L}\p{N}\s]/gu, ' ').trim().split(/\s+/);
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase();
}

export function Avatar({ app, size = 46 }: { app: Application; size?: number }) {
  const tint = stageTint[app.stage];
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: tint.bg, alignItems: 'center', justifyContent: 'center' }} importantForAccessibility="no-hide-descendants">
      <Text style={{ fontFamily: font.bold, fontSize: size * 0.36, color: tint.fg }} maxFontSizeMultiplier={1}>
        {initials(app.company)}
      </Text>
    </View>
  );
}

/** The meter fills as the silence nears the day a follow-up is due, then turns marigold. */
export function JobRow({ app, days, due, note, first, onPress }: Props) {
  const hasDays = days !== undefined && days !== null;
  const unit = days === 1 ? 'day' : 'days';
  const wait = WAIT_DAYS[app.stage];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[app.company, app.role, STAGE_LABEL[app.stage], hasDays ? `${days} ${unit} quiet` : '', due ? 'follow-up due' : '', note ?? ''].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [r.row, !first && s.divider, pressed && { backgroundColor: color.mist }]}
    >
      <Avatar app={app} />
      <View style={r.text}>
        <Text style={r.company} numberOfLines={2}>
          {app.company}
        </Text>
        <Text style={s.small} numberOfLines={2}>
          {app.role}
        </Text>
        <View style={r.meta}>
          <StageBadge stage={app.stage} />
          {note ? <Text style={[s.small, { flexShrink: 1 }]}>{note}</Text> : null}
        </View>
      </View>
      {hasDays ? (
        <View style={r.days}>
          <Text style={r.number} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {days}
          </Text>
          <Text style={r.unit} maxFontSizeMultiplier={1.2}>
            {unit} quiet
          </Text>
          {wait ? (
            <View style={r.track}>
              <View style={{ height: 5, borderRadius: 3, width: `${Math.min(100, (days / wait) * 100)}%`, backgroundColor: due ? color.due : color.ink }} />
            </View>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const r = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.l, paddingVertical: 14, backgroundColor: color.surface },
  text: { flex: 1, minWidth: 0, gap: 1 },
  company: { fontFamily: font.semi, fontSize: 17, lineHeight: 23, color: color.ink },
  meta: { flexDirection: 'row', alignItems: 'center', gap: space.s, marginTop: 5 },
  days: { width: 70, alignItems: 'flex-end' },
  number: { fontFamily: font.display, fontSize: 26, lineHeight: 31, color: color.ink, fontVariant: ['tabular-nums'] },
  unit: { fontFamily: font.regular, fontSize: 12, lineHeight: 16, color: color.muted },
  track: { alignSelf: 'stretch', height: 5, borderRadius: 3, backgroundColor: color.mist, marginTop: 6, overflow: 'hidden' },
});
