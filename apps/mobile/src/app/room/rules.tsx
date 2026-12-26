import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { rulesEqual } from '@tpg/core';
import { useDraft } from '@/features/room/draft';
import { RulesEditor } from '@/features/room/RulesEditor';
import { usePrefs } from '@/features/prefs/store';
import { useFeature } from '@/features/premium/store';
import { useConfig } from '@/features/remote/store';
import { newId } from '@/lib/random';
import { Button, Chip, Chips, confirm, Dialog, Field, IconButton, Screen, Section, toast } from '@/ui/kit';

export default function RulesScreen() {
  const rules = useDraft((s) => s.rules);
  const setRules = (r: typeof rules) => useDraft.setState({ rules: r });
  const presets = usePrefs((s) => s.presets);
  const { defaultRules, freePresetLimit } = useConfig((s) => s.config);
  const unlimited = useFeature('morePresets');
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const current = presets.find((p) => rulesEqual(p.rules, rules));

  const startSave = () => {
    if (!unlimited && presets.length >= freePresetLimit) {
      toast(`You can save ${freePresetLimit} presets. Remove one, or get Premium for more.`);
      return;
    }
    setNaming(true);
  };
  const save = () => {
    usePrefs.getState().set({ presets: [...presets, { id: newId(), name: name.trim().slice(0, 30), rules }] });
    setNaming(false); setName('');
  };
  const removePreset = async () => {
    if (current && (await confirm({ title: `Delete “${current.name}”?`, yes: 'Delete', danger: true }))) usePrefs.getState().set({ presets: presets.filter((p) => p.id !== current.id) });
  };

  return (
    <Screen title="Game rules" footer={<Button testID="rules-done" label="Done" kind="primary" onPress={() => router.back()} />}>
      <Section title="Presets" right={current ? <IconButton icon="trash" label={`Delete preset ${current.name}`} onPress={removePreset} /> : undefined}>
        <Chips>
          <Chip role="radio" label="Classic" on={rulesEqual(rules, defaultRules)} onPress={() => setRules(defaultRules)} />
          {presets.map((p) => <Chip key={p.id} role="radio" label={p.name} on={current?.id === p.id} onPress={() => setRules(p.rules)} />)}
        </Chips>
      </Section>
      <RulesEditor rules={rules} onChange={setRules} />
      <View>
        {!current && !rulesEqual(rules, defaultRules) ? <Button label="Save as preset" onPress={startSave} /> : null}
        <Button testID="reset-rules" label="Reset to Defaults" kind="plain" disabled={rulesEqual(rules, defaultRules)} onPress={() => setRules(defaultRules)} />
      </View>
      <Dialog visible={naming} title="Name this preset" onClose={() => setNaming(false)}>
        <Field label="Preset name" value={name} onChangeText={setName} maxLength={30} autoFocus onSubmitEditing={() => { if (name.trim()) save(); }} />
        <Button label="Save" kind="primary" disabled={!name.trim()} onPress={save} />
        <Button label="Cancel" kind="plain" onPress={() => setNaming(false)} />
      </Dialog>
    </Screen>
  );
}
