import { useNavigation } from '@react-navigation/native';
import { Text, View } from 'react-native';
import { plural } from '../components/format';
import { JobRow } from '../components/JobRow';
import { Button, ScrollScreen, Section, s } from '../components/ui';
import { dueFollowUps, followUpStatus } from '../domain/followups';
import { useStore } from '../store';
import { space } from '../theme';

export function TodayScreen() {
  const nav = useNavigation();
  const { applications, today, loadSample } = useStore();

  if (applications.length === 0) {
    return (
      <ScrollScreen>
        <Text style={s.h1} accessibilityRole="header">
          Know who has gone quiet
        </Text>
        <Text style={[s.body, { marginTop: space.s, marginBottom: space.xl }]}>
          Add the jobs you applied for. HuntMate counts the days since you last heard anything and shows who needs a follow-up.
        </Text>
        <View style={{ gap: space.m }}>
          <Button label="Add a job" kind="primary" onPress={() => nav.navigate('JobForm')} />
          <Button label="Try sample data" onPress={loadSample} />
          <Button label="Import backup" onPress={() => nav.navigate('Settings')} />
        </View>
      </ScrollScreen>
    );
  }

  const due = dueFollowUps(applications, today);
  const all = applications.map((app) => ({ app, status: followUpStatus(app, today) }));
  const waiting = all
    .flatMap(({ app, status }) => (status.kind === 'waiting' ? [{ app, status }] : []))
    .sort((a, b) => a.status.dueIn - b.status.dueIn);
  const exhausted = all.flatMap(({ app, status }) => (status.kind === 'exhausted' ? [{ app, status }] : []));
  const noDate = all.filter(({ status }) => status.kind === 'no_date');
  const open = (id: string) => nav.navigate('JobDetail', { id });

  return (
    <ScrollScreen>
      <Text style={s.h1} accessibilityRole="header">
        {due.length ? `${plural(due.length, 'follow-up')} due` : 'No follow-ups due'}
      </Text>
      {due.length ? (
        <View style={[s.surface, { marginTop: space.l }]}>
          {due.map(({ app, status }, i) => (
            <JobRow key={app.id} app={app} days={status.silentDays} due first={i === 0} onPress={() => open(app.id)} />
          ))}
        </View>
      ) : (
        <Text style={[s.body, { marginTop: space.s }]}>
          {waiting.length ? 'Nobody has been quiet long enough yet.' : 'Nothing is waiting for a reply with a known date.'}
        </Text>
      )}
      {waiting.length ? (
        <Section title="Coming up">
          <View style={s.surface}>
            {waiting.map(({ app, status }, i) => (
              <JobRow key={app.id} app={app} days={status.silentDays} note={`due in ${plural(status.dueIn, 'day')}`} first={i === 0} onPress={() => open(app.id)} />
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
              <JobRow key={app.id} app={app} note="tap to add a date" first={i === 0} onPress={() => nav.navigate('JobForm', { id: app.id })} />
            ))}
          </View>
        </Section>
      ) : null}
    </ScrollScreen>
  );
}
