import { useNavigation } from '@react-navigation/native';
import { useState } from 'react';
import { FlatList, ScrollView, Text, View } from 'react-native';
import { JobRow } from '../components/JobRow';
import { Button, Chip, Field, s, StorageBanner } from '../components/ui';
import { followUpStatus, isOpen, silentDays } from '../domain/followups';
import { STAGE_LABEL, STAGES, type Stage } from '../domain/types';
import { useStore } from '../store';
import { color, space } from '../theme';

export function JobsScreen() {
  const nav = useNavigation();
  const { applications, today } = useStore();
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState<Stage | null>(null);

  const q = query.trim().toLowerCase();
  const found = applications.filter((a) => !q || [a.company, a.role, a.location, a.source, a.notes].some((v) => v.toLowerCase().includes(q)));
  const shown = found.filter((a) => !stage || a.stage === stage);
  const count = (st: Stage) => found.filter((a) => a.stage === st).length;
  const stages = STAGES.filter((st) => st === stage || applications.some((a) => a.stage === st));

  return (
    <View style={s.screen}>
      <StorageBanner />
      <View style={{ padding: space.l, paddingBottom: space.m, gap: space.m }}>
        <Field label="Search your jobs" testID="jobs-search" placeholder="Company, role or place" value={query} onChangeText={setQuery} autoCorrect={false} />
        {applications.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s }} style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled">
            <Chip label={`All ${found.length}`} selected={!stage} onPress={() => setStage(null)} />
            {stages.map((st) => (
              <Chip key={st} label={`${STAGE_LABEL[st]} ${count(st)}`} selected={stage === st} onPress={() => setStage(stage === st ? null : st)} />
            ))}
          </ScrollView>
        ) : null}
        <Button label="Add a job" kind="primary" testID="jobs-add" onPress={() => nav.navigate('JobForm')} />
      </View>
      <FlatList
        data={shown}
        keyExtractor={(a) => a.id}
        keyboardShouldPersistTaps="handled"
        style={{ borderTopWidth: 1, borderTopColor: color.line }}
        renderItem={({ item, index }) => (
          <JobRow
            app={item}
            days={isOpen(item) ? silentDays(item, today) : undefined}
            due={followUpStatus(item, today).kind === 'due'}
            note={isOpen(item) && silentDays(item, today) === null ? 'date missing' : undefined}
            first={index === 0}
            onPress={() => nav.navigate('JobDetail', { id: item.id })}
          />
        )}
        ListEmptyComponent={
          <View style={{ padding: space.l, gap: space.m, alignItems: 'flex-start' }}>
            {applications.length === 0 ? (
              <Text style={s.body}>No jobs yet. Add the last one you applied for.</Text>
            ) : (
              <>
                <Text style={s.body}>
                  {`No ${stage ? `jobs at the ${STAGE_LABEL[stage].toLowerCase()} stage` : 'jobs'}${q ? ` match "${query.trim()}"` : ''}.`}
                </Text>
                <Button
                  label="Show all jobs"
                  onPress={() => {
                    setQuery('');
                    setStage(null);
                  }}
                />
              </>
            )}
          </View>
        }
      />
    </View>
  );
}
