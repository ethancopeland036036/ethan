import { router } from 'expo-router';
import { ContentPicker, usePool } from '@/features/room/ContentPicker';
import { usePrefs } from '@/features/prefs/store';
import { useQuickPlay } from '@/features/quickplay/store';
import { Button, IconButton, Screen, Text } from '@/ui/kit';

export default function QuickSetup() {
  const selection = usePrefs((s) => s.selection);
  const empty = usePool(selection).length === 0;
  const start = () => { if (useQuickPlay.getState().start()) router.push('/quick/play'); };
  return (
    <Screen title="Quick Play" right={<IconButton icon="edit" label="Card appearance" onPress={() => router.push('/display')} />}
      footer={<Button testID="quick-start" label={empty ? 'Choose a category' : 'Start'} kind="primary" big disabled={empty} onPress={start} />}>
      <Text v="small">Everyone plays on their own phone. Two phones can sometimes pick the same person. Create a room to rule that out.</Text>
      <ContentPicker value={selection} onChange={(s) => usePrefs.getState().set({ selection: s })} />
    </Screen>
  );
}
