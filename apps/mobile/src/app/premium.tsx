import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import type { PremiumFeature, StoreProduct } from '@tpg/core';
import { billing } from '@/features/premium/billing';
import { usePremium, usePremiumStore } from '@/features/premium/store';
import { useConfig } from '@/features/remote/store';
import { Icon } from '@/ui/Icon';
import { success } from '@/ui/haptics';
import { Button, Card, Screen, Text, toast } from '@/ui/kit';
import { space, useTheme } from '@/ui/theme';

const BENEFITS: Record<PremiumFeature, string> = {
  removeAds: 'No ads', themes: 'Every card color', advancedStats: 'Streaks and detailed stats', morePresets: 'Unlimited rule presets', deckTools: 'Change a whole deck at once',
};

export default function Premium() {
  const t = useTheme();
  const owned = usePremium();
  const gates = useConfig((s) => s.config.premium);
  const [products, setProducts] = useState<StoreProduct[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false); setProducts(null);
    if (!billing.available) return setProducts([]);
    try { setProducts(await Promise.race([billing.products(), new Promise<never>((_, no) => setTimeout(() => no(new Error('timeout')), 10_000))])); } catch { setFailed(true); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const buy = async (id: string) => {
    const r = await usePremiumStore.getState().buy(id);
    if (r === 'purchased') { success(); toast('Premium is on. Thank you.'); }
    else if (r === 'pending') toast('Your purchase is waiting for approval. Premium turns on as soon as it goes through.');
    else if (r === 'failed') toast('The purchase did not go through. You were not charged.');
  };
  const restore = async () => {
    const r = await usePremiumStore.getState().restore();
    toast(r === 'restored' ? 'Premium restored' : r === 'none' ? 'No purchase found for this store account' : 'Could not reach the store. Try again.');
  };

  return (
    <Screen title={owned ? 'You have Premium' : 'Premium'}>
      {owned ? null : <Text>The whole game is free. Premium adds a few extras.</Text>}
      <Card>{(Object.keys(BENEFITS) as PremiumFeature[]).filter((k) => gates[k]).map((k) => <View key={k} style={{ flexDirection: 'row', gap: space.m, alignItems: 'center' }}><Icon name="check" color={t.goldText} /><Text v="strong">{BENEFITS[k]}</Text></View>)}</Card>
      {owned ? null : (
        <View style={{ gap: space.m }}>
          {failed ? <><Text center>Could not reach the store.</Text><Button label="Try again" onPress={load} /></>
            : products === null ? <Button label="Checking the store" busy onPress={() => {}} />
            : products.length === 0 ? <Text center color={t.muted}>Premium is not on sale yet.</Text>
            : products.map((p) => <View key={p.id} style={{ gap: space.xs }}><Button label={`Get Premium for ${p.price}`} kind="primary" big onPress={() => buy(p.id)} /><Text v="small" center>{p.kind === 'lifetime' ? 'One payment. No subscription.' : 'Renews automatically until you cancel in your store account.'}</Text></View>)}
          <Button label="Restore purchases" kind="plain" onPress={restore} />
          <View style={{ flexDirection: 'row', justifyContent: 'center' }}><Button label="Terms" kind="plain" onPress={() => router.push('/legal/terms')} /><Button label="Privacy" kind="plain" onPress={() => router.push('/legal/privacy')} /></View>
        </View>
      )}
    </Screen>
  );
}
