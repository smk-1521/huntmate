import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useLayoutEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { errorText } from '../components/format';
import { DateField } from '../components/DateField';
import { Button, Chip, ErrorText, Field, ScrollScreen, s } from '../components/ui';
import { addApplication, editApplication } from '../domain/operations';
import { applicationSchema, STAGE_LABEL, STAGES, type Stage } from '../domain/types';
import { useStore } from '../store';
import { space } from '../theme';
import type { RootParams } from './nav';

const fieldsSchema = applicationSchema.pick({
  company: true, role: true, location: true, source: true, stage: true, appliedOn: true, lastContactOn: true, notes: true,
});

export function JobFormScreen({ route, navigation }: NativeStackScreenProps<RootParams, 'JobForm'>) {
  const { applications, setApplications, today } = useStore();
  const id = route.params?.id;
  const [original] = useState(() => applications.find((a) => a.id === id));
  const [form, setForm] = useState({
    company: original?.company ?? '',
    role: original?.role ?? '',
    location: original?.location ?? '',
    source: original?.source ?? '',
    appliedOn: original?.appliedOn ?? '',
    lastContactOn: original?.lastContactOn ?? '',
    notes: original?.notes ?? '',
  });
  const [stage, setStage] = useState<Stage>(original?.stage ?? 'applied');
  const [unknownDate, setUnknownDate] = useState(!!original && !original.appliedOn);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useLayoutEffect(() => navigation.setOptions({ title: id ? 'Edit job' : 'Add a job' }), [navigation, id]);

  const set = (key: keyof typeof form) => (value: string) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '', form: '' }));
  };

  const save = () => {
    const applied = form.appliedOn.trim();
    const contact = form.lastContactOn.trim();
    const result = fieldsSchema.safeParse({ ...form, stage, appliedOn: applied || null, lastContactOn: contact || null });
    const next: Record<string, string> = {};
    if (!result.success) for (const issue of result.error.issues) next[String(issue.path[0])] ??= issue.message;
    if (!applied && !unknownDate && stage !== 'saved') next.appliedOn ??= 'Add a date, or choose "Don\'t remember"';
    if (applied > today) next.appliedOn ??= 'This date is in the future';
    if (contact > today) next.lastContactOn ??= 'This date is in the future';
    if (!result.success || Object.keys(next).length) {
      setErrors({ ...next, form: 'Check the fields marked above.' });
      return;
    }
    const values = result.data;
    try {
      setApplications((apps) => (id ? editApplication(apps, id, values, today) : addApplication(apps, values)));
      navigation.goBack();
    } catch (e) {
      setErrors({ form: errorText(e) });
    }
  };

  return (
    <ScrollScreen footer={<><ErrorText>{errors.form}</ErrorText><Button label={id ? 'Save changes' : 'Save job'} accessibilityLabel="Save job" kind="primary" testID="job-save" onPress={save} /></>}>
      <View style={{ gap: space.xl }}>
        <Field label="Company" testID="job-company" placeholder="Where you applied" value={form.company} onChangeText={set('company')} error={errors.company} autoCapitalize="words" />
        <Field label="Role" testID="job-role" placeholder="Job title in the advert" value={form.role} onChangeText={set('role')} error={errors.role} autoCapitalize="words" />
        <View style={{ gap: space.s }}>
          <Text style={s.label}>Stage</Text>
          <View style={s.wrap}>
            {STAGES.map((st) => (
              <Chip key={st} label={STAGE_LABEL[st]} selected={stage === st} onPress={() => setStage(st)} />
            ))}
          </View>
        </View>
        <DateField
          label="Applied on"
          testID="job-date"
          value={form.appliedOn}
          max={today}
          placeholder={unknownDate ? 'Date not known' : 'Choose a date'}
          error={errors.appliedOn}
          emptyLabel="Don't remember"
          onChange={(v) => {
            setUnknownDate(false);
            set('appliedOn')(v);
          }}
          onEmpty={() => {
            setUnknownDate(true);
            set('appliedOn')('');
          }}
        />
        <DateField
          label="Last reply or interview"
          testID="job-last-contact"
          value={form.lastContactOn}
          max={today}
          placeholder="None yet"
          error={errors.lastContactOn}
          emptyLabel="None yet"
          onChange={set('lastContactOn')}
          onEmpty={() => set('lastContactOn')('')}
        />
        <Field label="Location" placeholder="Optional" value={form.location} onChangeText={set('location')} error={errors.location} />
        <Field label="Where you found it" placeholder="Optional, such as Naukri or a friend" value={form.source} onChangeText={set('source')} error={errors.source} />
        <Field label="Notes" placeholder="Optional: contact names, salary, what was said" value={form.notes} onChangeText={set('notes')} error={errors.notes} multiline />
      </View>
    </ScrollScreen>
  );
}
