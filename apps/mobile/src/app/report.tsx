import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { roomErrorText } from '@tpg/core';
import { publicRpc, rpc } from '@/lib/backend';
import { Button, Chip, Chips, Field, Screen, Text, toast } from '@/ui/kit';
import { space, useTheme } from '@/ui/theme';

// Ad and card reports need no guest account, so sending one from Quick Play does not create one.
const REASONS = [['offensive', 'Offensive'], ['harassment', 'Harassment'], ['private_info', 'Private information'], ['sexual', 'Sexual content'], ['copyright', 'Copyright'], ['misleading', 'Misleading'], ['other', 'Something else']] as const;

export default function Report() {
  const t = useTheme();
  const { kind = 'player', target = '', content = '' } = useLocalSearchParams<{ kind: string; target: string; content: string }>();
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [error, setError] = useState('');
  const send = async () => {
    setError('');
    try {
      await (kind === 'ad' || kind === 'card' ? publicRpc : rpc)('submit_report', { p_kind: kind, p_target: target, p_content: content, p_reason: reason, p_details: details });
      toast('Thank you. We will review this.');
      router.back();
    } catch (e) { setError(roomErrorText((e as { code?: string }).code)); }
  };
  return (
    <Screen title="Report" footer={<>{error ? <Text center color={t.danger}>{error}</Text> : null}<Button label="Send report" kind="primary" disabled={!reason} onPress={send} /></>}>
      <Text v="strong">{content}</Text>
      <View style={{ gap: space.m }}><Text>What is wrong?</Text><Chips>{REASONS.map(([v, l]) => <Chip key={v} role="radio" label={l} on={reason === v} onPress={() => setReason(v)} />)}</Chips></View>
      <Field label="Details (optional)" value={details} onChangeText={setDetails} maxLength={500} multiline style={{ minHeight: 110, textAlignVertical: 'top' }} />
    </Screen>
  );
}
