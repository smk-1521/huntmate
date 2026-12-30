import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { QuietBars } from '../components/Bars';
import { plural } from '../components/format';
import { JobRow } from '../components/JobRow';
import { Button, IconButton, ScrollScreen, Section, s } from '../components/ui';
import { MONTH_NAMES } from '../domain/calendar';
import { dueFollowUps, followUpStatus, isOpen, silentDays } from '../domain/followups';
import type { Stage } from '../domain/types';
import { useStore } from '../store';
import { color, font, radius, space } from '../theme';

const MAX_BARS = 10;
const PIPELINE: { stage: Stage; label: string }[] = [
  { stage: 'applied', label: 'Applied' },
  { stage: 'task', label: 'Tasks' },
  { stage: 'interview', label: 'Interviews' },
  { stage: 'offer', label: 'Offers' },
];

function greeting(name: string): string {
  const h = new Date().getHours();
  const part = h < 5 || h >= 17 ? 'Good evening' : h < 12 ? 'Good morning' : 'Good afternoon';
  const first = name.trim().split(/\s+/)[0];
  return first ? `${part}, ${first}` : part;
}
const longDay = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday}, ${d} ${MONTH_NAMES[m - 1]}`;
};

export function TodayScreen() {
  const nav = useNavigation();
  const { applications, today, profile, loadSample } = useStore();
  const open = (id: string) => nav.navigate('JobDetail', { id });

  const page = (children: ReactNode) => (
    <ScrollScreen header={false}>
      <View style={t.top}>
        <View style={{ flex: 1 }}>
          <Text style={t.hello} accessibilityRole="header" numberOfLines={2}>
            {greeting(profile.name)}
          </Text>
          <Text style={s.small}>{longDay(today)}</Text>
        </View>
        <IconButton icon="add" label="Add a job" testID="today-add" onPress={() => nav.navigate('JobForm')} />
        <IconButton icon="settings-outline" label="Settings" testID="open-settings" onPress={() => nav.navigate('Settings')} />
      </View>
      {children}
    </ScrollScreen>
  );

  if (applications.length === 0) {
    return page(
      <View style={[t.hero, { gap: space.m }]}>
        <Text style={t.heroTitle}>Add the jobs you applied for</Text>
        <Text style={t.heroText}>HuntMate counts the days since each company last replied and tells you when to follow up.</Text>
        <Button label="Add a job" icon="add" onPress={() => nav.navigate('JobForm')} />
        <Pressable accessibilityRole="button" onPress={loadSample} style={t.heroLink}>
          <Text style={t.heroLinkText}>Try sample data</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => nav.navigate('Settings')} style={t.heroLink}>
          <Text style={t.heroLinkText}>Import a backup</Text>
        </Pressable>
      </View>,
    );
  }

  const due = dueFollowUps(applications, today);
  const all = applications.map((app) => ({ app, status: followUpStatus(app, today) }));
  const waiting = all
    .flatMap(({ app, status }) => (status.kind === 'waiting' ? [{ app, status }] : []))
    .sort((a, b) => a.status.dueIn - b.status.dueIn);
  const exhausted = all.flatMap(({ app, status }) => (status.kind === 'exhausted' ? [{ app, status }] : []));
  const noDate = all.filter(({ status }) => status.kind === 'no_date');
  const bars = applications
    .flatMap((app) => {
      const days = isOpen(app) ? silentDays(app, today) : null;
      return days === null ? [] : [{ id: app.id, label: app.company, days, due: due.some((d) => d.app.id === app.id) }];
    })
    .sort((a, b) => a.days - b.days)
    .slice(-MAX_BARS);

  return page(
    <>
      <View style={t.hero}>
        <Text style={t.heroTitle} accessibilityRole="header">
          {due.length ? `${plural(due.length, 'follow-up')} due` : 'No follow-ups due'}
        </Text>
        <Text style={t.heroText}>
          {due.length ? `Start with ${due[0].app.company}, quiet for ${plural(due[0].status.silentDays, 'day')}.` : waiting.length ? 'Nobody has been quiet long enough yet.' : 'Nothing is waiting for a reply with a known date.'}
        </Text>
        {bars.length ? (
          <View style={{ marginTop: space.l }}>
            <QuietBars bars={bars} height={104} onPress={open} />
            <Text style={[s.small, { color: color.onDarkMuted, marginTop: space.m }]}>Days since each company replied. Tap a bar to open it.</Text>
          </View>
        ) : null}
      </View>

      <Pressable testID="ask-anything" accessibilityRole="button" accessibilityLabel="Ask HuntMate anything" onPress={() => nav.navigate('Tabs', { screen: 'Agent' })} style={({ pressed }) => [t.ask, pressed && s.pressed]}>
        <Ionicons name="sparkles" size={19} color={color.ink} />
        <Text style={[s.body, { flex: 1, color: color.muted }]}>Ask HuntMate anything</Text>
        <Ionicons name="arrow-forward" size={19} color={color.ink} />
      </Pressable>

      <View style={t.pipeline}>
        {PIPELINE.map(({ stage, label }) => {
          const n = applications.filter((a) => a.stage === stage).length;
          return (
            <Pressable key={stage} accessibilityRole="button" accessibilityLabel={`${label}: ${n}`} onPress={() => nav.navigate('Tabs', { screen: 'Jobs', params: { stage } })} style={({ pressed }) => [t.stat, pressed && s.pressed]}>
              <Text style={t.statNumber} maxFontSizeMultiplier={1.2}>
                {n}
              </Text>
              <Text style={[s.small, { fontSize: 13 }]} numberOfLines={1} maxFontSizeMultiplier={1.1}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {due.length ? (
        <Section title="Write to these today">
          <View style={s.surface}>
            {due.map(({ app, status }, i) => (
              <JobRow key={app.id} app={app} days={status.silentDays} due first={i === 0} onPress={() => open(app.id)} />
            ))}
          </View>
        </Section>
      ) : null}
      {waiting.length ? (
        <Section title="Coming up">
          <View style={s.surface}>
            {waiting.map(({ app, status }, i) => (
              <JobRow key={app.id} app={app} days={status.silentDays} note={`Due in ${plural(status.dueIn, 'day')}`} first={i === 0} onPress={() => open(app.id)} />
            ))}
          </View>
        </Section>
      ) : null}
      {exhausted.length ? (
        <Section title="Followed up twice, no reply">
          <View style={s.surface}>
            {exhausted.map(({ app, status }, i) => (
              <JobRow key={app.id} app={app} days={status.silentDays} first={i === 0} onPress={() => open(app.id)} />
            ))}
          </View>
        </Section>
      ) : null}
      {noDate.length ? (
        <Section title="Date missing">
          <Text style={s.small}>Add a date so the quiet days can be counted.</Text>
          <View style={s.surface}>
            {noDate.map(({ app }, i) => (
              <JobRow key={app.id} app={app} note="Tap to add a date" first={i === 0} onPress={() => nav.navigate('JobForm', { id: app.id })} />
            ))}
          </View>
        </Section>
      ) : null}
    </>,
  );
}

const t = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', marginBottom: space.l, marginRight: -space.s },
  hello: { fontFamily: font.display, fontSize: 26, lineHeight: 31, letterSpacing: -0.3, color: color.ink },
  hero: { backgroundColor: color.ink, borderRadius: radius.xl, padding: space.xl },
  heroTitle: { fontFamily: font.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.5, color: color.onDark },
  heroText: { fontFamily: font.regular, fontSize: 16, lineHeight: 23, color: color.onDarkMuted, marginTop: 4 },
  heroLink: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  heroLinkText: { fontFamily: font.semi, fontSize: 16, color: color.onDark },
  ask: { flexDirection: 'row', alignItems: 'center', gap: space.m, minHeight: 56, marginTop: space.m, paddingHorizontal: space.l + 2, borderRadius: radius.pill, backgroundColor: color.surface },
  pipeline: { flexDirection: 'row', marginTop: space.l },
  stat: { flex: 1, minHeight: 60, paddingVertical: space.s, paddingLeft: space.s },
  statNumber: { fontFamily: font.display, fontSize: 28, lineHeight: 33, color: color.ink, fontVariant: ['tabular-nums'] },
});
