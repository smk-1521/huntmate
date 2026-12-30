import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Chip, Field, ScrollScreen, Section, s } from '../components/ui';
import { canonicalSkill, matchJob } from '../domain/skills';
import { useStore } from '../store';
import { color, font, space } from '../theme';

export function MatchScreen() {
  const { profile, setProfile } = useStore();
  const [text, setText] = useState('');
  const [skill, setSkill] = useState('');
  const match = useMemo(() => matchJob(text, profile.skills), [text, profile.skills]);

  const add = (name: string) => {
    const names = name.split(',').map(canonicalSkill).filter(Boolean);
    const skills = [...profile.skills];
    for (const n of names) if (!skills.some((x) => x.toLowerCase() === n.toLowerCase())) skills.push(n);
    setProfile({ ...profile, skills });
  };
  const addTyped = () => {
    if (!skill.trim()) return;
    add(skill);
    setSkill('');
  };

  return (
    <ScrollScreen>
      <Field
        label="Job description"
        hint="Compares the skills named here with yours. It does not judge your experience."
        testID="match-input"
        placeholder="Paste the job description here"
        value={text}
        onChangeText={setText}
        multiline
        style={{ height: 180 }}
      />
      {text ? <Button label="Clear text" kind="plain" onPress={() => setText('')} /> : null}

      {text.trim() ? (
        match.percent === null ? (
          <Text style={[s.body, { marginTop: space.m }]}>No skill names found in this text. Paste the part that lists the requirements.</Text>
        ) : (
          <>
            <View style={[s.card, { marginTop: space.m, backgroundColor: color.ink }]} accessibilityLiveRegion="polite">
              <Text style={{ fontFamily: font.display, fontSize: 60, lineHeight: 64, letterSpacing: -1, color: color.onDark, fontVariant: ['tabular-nums'] }}>{match.percent}%</Text>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: color.darkLine, overflow: 'hidden' }}>
                <View style={{ height: 8, borderRadius: 4, width: `${match.percent}%`, backgroundColor: color.due }} />
              </View>
              <Text style={[s.body, { color: color.onDark }]}>
                You have {match.matched.length} of the {match.required.length} skills named.
              </Text>
            </View>
            {match.matched.length ? (
              <Section title="You have">
                <Text style={s.body}>{match.matched.join(', ')}</Text>
              </Section>
            ) : null}
            {match.missing.length ? (
              <Section title="Missing from your skills">
                <View style={s.surface}>
                  {match.missing.map((m, i) => (
                    <View key={m} style={[{ flexDirection: 'row', alignItems: 'center', paddingLeft: space.l, paddingRight: space.m, gap: space.m }, i > 0 && s.divider]}>
                      <Text style={[s.body, { flex: 1 }]}>{m}</Text>
                      <Button label="I have this" kind="plain" accessibilityLabel={`I have ${m}`} onPress={() => add(m)} />
                    </View>
                  ))}
                </View>
              </Section>
            ) : null}
          </>
        )
      ) : null}

      <Section title="My skills">
        {profile.skills.length ? (
          <>
            <Text style={s.small}>Tap a skill to remove it.</Text>
            <View style={s.wrap}>
              {profile.skills.map((x) => (
                <Chip key={x} label={`${x}  ×`} accessibilityLabel={`Remove ${x}`} onPress={() => setProfile({ ...profile, skills: profile.skills.filter((y) => y !== x) })} />
              ))}
            </View>
          </>
        ) : (
          <Text style={s.body}>No skills added yet. Add yours so there is something to compare.</Text>
        )}
        <Field label="Add a skill" hint="Separate several with commas" testID="skill-input" value={skill} onChangeText={setSkill} onSubmitEditing={addTyped} submitBehavior="submit" returnKeyType="done" />
        <Button label="Add skill" onPress={addTyped} disabled={!skill.trim()} />
      </Section>
    </ScrollScreen>
  );
}
