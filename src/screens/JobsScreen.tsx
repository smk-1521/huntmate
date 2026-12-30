import Ionicons from '@expo/vector-icons/Ionicons';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { JobRow } from '../components/JobRow';
import { Button, Chip, IconButton, s, StorageBanner } from '../components/ui';
import { followUpStatus, isOpen, silentDays } from '../domain/followups';
import { STAGE_LABEL, STAGES, type Stage } from '../domain/types';
import { useStore } from '../store';
import { color, radius, space } from '../theme';
import type { TabParams } from './nav';

export function JobsScreen({ route, navigation }: BottomTabScreenProps<TabParams, 'Jobs'>) {
  const nav = useNavigation();
  const { applications, today } = useStore();
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState<Stage | null>(null);

  // The counters on Today open this list already filtered.
  const asked = route.params?.stage;
  useEffect(() => {
    if (!asked) return;
    setStage(asked);
    setQuery('');
    navigation.setParams({ stage: undefined });
  }, [asked, navigation]);

  const q = query.trim().toLowerCase();
  const found = applications.filter((a) => !q || [a.company, a.role, a.location, a.source, a.notes].some((v) => v.toLowerCase().includes(q)));
  const shown = found.filter((a) => !stage || a.stage === stage);
  const count = (st: Stage) => found.filter((a) => a.stage === st).length;
  const stages = STAGES.filter((st) => st === stage || applications.some((a) => a.stage === st));

  return (
    <View style={s.screen}>
      <StorageBanner />
      <View style={{ paddingTop: space.xs, paddingBottom: space.m, gap: space.m }}>
        <View style={l.search}>
          <Ionicons name="search" size={19} color={color.muted} />
          <TextInput testID="jobs-search" accessibilityLabel="Search your jobs" placeholder="Company, role or place" placeholderTextColor={color.muted} value={query} onChangeText={setQuery} autoCorrect={false} style={[s.body, l.input]} />
          {query ? <IconButton icon="close-circle" label="Clear search" tint={color.muted} onPress={() => setQuery('')} /> : null}
        </View>
        {applications.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s, paddingHorizontal: space.l }} style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled">
            <Chip label={`All ${found.length}`} selected={!stage} onPress={() => setStage(null)} />
            {stages.map((st) => (
              <Chip key={st} label={`${STAGE_LABEL[st]} ${count(st)}`} selected={stage === st} onPress={() => setStage(stage === st ? null : st)} />
            ))}
          </ScrollView>
        ) : null}
      </View>
      <FlatList
        data={shown}
        keyExtractor={(a) => a.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: space.l, paddingBottom: 104 }}
        renderItem={({ item, index }) => (
          <View style={{ overflow: 'hidden', borderTopLeftRadius: index ? 0 : radius.l, borderTopRightRadius: index ? 0 : radius.l, borderBottomLeftRadius: index < shown.length - 1 ? 0 : radius.l, borderBottomRightRadius: index < shown.length - 1 ? 0 : radius.l }}>
          <JobRow
            app={item}
            days={isOpen(item) ? silentDays(item, today) : undefined}
            due={followUpStatus(item, today).kind === 'due'}
            note={isOpen(item) && silentDays(item, today) === null ? 'Date missing' : undefined}
            first={index === 0}
            onPress={() => nav.navigate('JobDetail', { id: item.id })}
          />
          </View>
        )}
        ListEmptyComponent={
          <View style={{ paddingVertical: space.l, gap: space.m, alignItems: 'flex-start' }}>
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
      <Pressable testID="jobs-add" accessibilityRole="button" accessibilityLabel="Add a job" onPress={() => nav.navigate('JobForm')} style={({ pressed }) => [l.fab, pressed && { opacity: 0.85 }]}>
        <Ionicons name="add" size={24} color={color.surface} />
        <Text style={[s.buttonText, { color: color.surface }]}>Add a job</Text>
      </Pressable>
    </View>
  );
}

const l = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: space.s, height: 52, marginHorizontal: space.l, paddingLeft: space.l, borderRadius: radius.pill, backgroundColor: color.surface },
  input: { flex: 1, minWidth: 0, height: '100%', paddingVertical: 0 },
  fab: { position: 'absolute', right: space.l, bottom: space.l, flexDirection: 'row', alignItems: 'center', gap: 6, height: 56, paddingLeft: space.l, paddingRight: space.xl, borderRadius: radius.pill, backgroundColor: color.ink, elevation: 4, shadowColor: color.ink, shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
});
