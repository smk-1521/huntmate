import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addDays, MONTH_NAMES, monthGrid, shiftMonth } from '../domain/calendar';
import { color, font, MAX_WIDTH, radius, space, TOUCH } from '../theme';
import { showDate } from './format';
import { Chip, ErrorText, IconButton, s } from './ui';

type Props = {
  label: string;
  value: string;
  /** Latest day that can be chosen, normally today. */
  max: string;
  onChange: (iso: string) => void;
  error?: string;
  placeholder?: string;
  /** Text of the button that leaves the date empty. */
  emptyLabel: string;
  onEmpty: () => void;
  testID?: string;
};

/** A field that opens a calendar. It is drawn here, so it looks the same on every phone and on the web. */
export function DateField({ label, value, max, onChange, error, placeholder = 'Choose a date', emptyLabel, onEmpty, testID }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value ? showDate(value) : placeholder}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [s.input, c.field, error ? { borderColor: color.danger } : null, pressed && s.pressed]}
      >
        <Text style={[s.body, { flex: 1 }, !value && { color: color.muted }]}>{value ? showDate(value) : placeholder}</Text>
        <Ionicons name="calendar-outline" size={20} color={color.muted} />
      </Pressable>
      <ErrorText>{error}</ErrorText>
      {open ? (
        <Calendar
          title={label}
          value={value}
          max={max}
          emptyLabel={emptyLabel}
          onClose={() => setOpen(false)}
          onPick={(iso) => {
            setOpen(false);
            onChange(iso);
          }}
          onEmpty={() => {
            setOpen(false);
            onEmpty();
          }}
        />
      ) : null}
    </View>
  );
}

type CalendarProps = { title: string; value: string; max: string; emptyLabel: string; onPick: (iso: string) => void; onEmpty: () => void; onClose: () => void };

function Calendar({ title, value, max, emptyLabel, onPick, onEmpty, onClose }: CalendarProps) {
  const insets = useSafeAreaInsets();
  const [y, m] = (value || max).split('-').map(Number);
  const [view, setView] = useState({ year: y, month: m - 1 });
  const [maxYear, maxMonth] = max.split('-').map(Number);
  const atEnd = view.year > maxYear || (view.year === maxYear && view.month >= maxMonth - 1);
  const go = (by: number) => setView((v) => shiftMonth(v.year, v.month, by));
  const month = `${MONTH_NAMES[view.month]} ${view.year}`;

  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={c.back}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close calendar" />
        <View style={[c.sheet, { paddingBottom: insets.bottom + space.xl }]} accessibilityViewIsModal>
          <View style={c.head}>
            <Text style={[s.h2, { flex: 1 }]} accessibilityRole="header">
              {title}
            </Text>
            <IconButton icon="close" label="Close" onPress={onClose} />
          </View>
          <View style={s.wrap}>
            <Chip label="Today" onPress={() => onPick(max)} />
            <Chip label="Yesterday" onPress={() => onPick(addDays(max, -1))} />
            <Chip label="A week ago" onPress={() => onPick(addDays(max, -7))} />
            <Chip label={emptyLabel} onPress={onEmpty} />
          </View>
          <View style={c.nav}>
            <IconButton icon="chevron-back" label="Previous month" onPress={() => go(-1)} />
            <Text style={[s.strong, { flex: 1, textAlign: 'center' }]} accessibilityLiveRegion="polite" testID="calendar-month">
              {month}
            </Text>
            <IconButton icon="chevron-forward" label="Next month" onPress={() => go(1)} disabled={atEnd} />
          </View>
          <View style={c.week}>
            {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
              <Text key={d} style={[s.small, c.cellText, { flex: 1 }]}>
                {d}
              </Text>
            ))}
          </View>
          {monthGrid(view.year, view.month).map((week, i) => (
            <View key={i} style={c.week}>
              {week.map((iso, j) => {
                if (!iso) return <View key={j} style={c.cell} />;
                const off = iso > max;
                const on = iso === value;
                return (
                  <Pressable
                    key={iso}
                    testID={`day-${iso}`}
                    disabled={off}
                    accessibilityRole="button"
                    accessibilityLabel={showDate(iso)}
                    accessibilityState={{ selected: on, disabled: off }}
                    onPress={() => onPick(iso)}
                    style={({ pressed }) => [c.cell, pressed && s.pressed]}
                  >
                    <View style={[c.day, iso === max && c.today, on && c.on]}>
                      <Text style={[s.body, c.cellText, off && { color: '#A9B6B1' }, on && { color: color.surface, fontFamily: font.bold }]}>{Number(iso.slice(8))}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const c = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  back: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(8, 24, 20, 0.55)' },
  sheet: { width: '100%', maxWidth: MAX_WIDTH, backgroundColor: color.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, paddingTop: space.m, paddingHorizontal: space.l, gap: space.s },
  head: { flexDirection: 'row', alignItems: 'center' },
  nav: { flexDirection: 'row', alignItems: 'center', marginTop: space.s },
  week: { flexDirection: 'row' },
  cell: { flex: 1, height: TOUCH - 4, alignItems: 'center', justifyContent: 'center' },
  cellText: { textAlign: 'center', fontVariant: ['tabular-nums'] },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  today: { borderWidth: 1.5, borderColor: color.ink },
  on: { backgroundColor: color.ink, borderColor: color.ink },
});
