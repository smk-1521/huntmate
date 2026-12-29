import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useLayoutEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { errorText } from '../components/format';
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
    <ScrollScreen>
      <View style={{ gap: space.l }}>
        <Field label="Company" testID="job-company" value={form.company} onChangeText={set('company')} error={errors.company} autoCapitalize="words" />
        <Field label="Role" testID="job-role" value={form.role} onChangeText={set('role')} error={errors.role} autoCapitalize="words" />
        <View style={{ gap: space.s }}>
          <Text style={s.label}>Stage</Text>
          <View style={s.wrap}>
            {STAGES.map((st) => (
              <Chip key={st} label={STAGE_LABEL[st]} selected={stage === st} onPress={() => setStage(st)} />
            ))}
          </View>
        </View>
        <View style={{ gap: space.s }}>
          <Field
            label="Applied on"
            hint="Year-month-day, for example 2026-12-05"
            testID="job-date"
            placeholder={unknownDate ? 'Date not known' : 'YYYY-MM-DD'}
            value={form.appliedOn}
            onChangeText={(v) => {
              setUnknownDate(false);
              set('appliedOn')(v);
            }}
            error={errors.appliedOn}
            autoCorrect={false}
            maxLength={10}
          />
          <View style={s.wrap}>
            <Chip
              label="Today"
              accessibilityLabel="Applied today"
              selected={form.appliedOn === today}
              onPress={() => {
                setUnknownDate(false);
                set('appliedOn')(today);
              }}
            />
            <Chip
              label="Don't remember"
              selected={unknownDate}
              onPress={() => {
                setUnknownDate(true);
                set('appliedOn')('');
              }}
            />
          </View>
        </View>
        <Field
          label="Last contact (optional)"
          hint="The last reply, interview or follow-up, as year-month-day"
          testID="job-last-contact"
          placeholder="YYYY-MM-DD"
          value={form.lastContactOn}
          onChangeText={set('lastContactOn')}
          error={errors.lastContactOn}
          autoCorrect={false}
          maxLength={10}
        />
        <Field label="Location (optional)" value={form.location} onChangeText={set('location')} error={errors.location} />
        <Field label="Source (optional)" hint="Where you found it, such as Naukri or a friend" value={form.source} onChangeText={set('source')} error={errors.source} />
        <Field label="Notes (optional)" value={form.notes} onChangeText={set('notes')} error={errors.notes} multiline />
        <ErrorText>{errors.form}</ErrorText>
        <Button label="Save" accessibilityLabel="Save job" kind="primary" testID="job-save" onPress={save} />
      </View>
    </ScrollScreen>
  );
}
