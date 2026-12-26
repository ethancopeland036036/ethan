import { Image } from 'expo-image';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useConfig } from '@/features/remote/store';
import { Button, Dialog, IconButton, Text } from '@/ui/kit';
import { font, space } from '@/ui/theme';
import { trackAd, useAds, type ShowingAd } from './manager';

const LOAD_MS = 5000;

/** Mounted once at the root. Shows the break announcement and our own sponsors' ads. */
export function AdHost() {
  const { announce, showing } = useAds();
  return (
    <>
      <Dialog visible={announce !== null} title="Quick ad break" message="It keeps the game free for everyone." onClose={() => announce?.(false)}>
        <Button testID="ad-continue" label="Watch" kind="primary" onPress={() => announce?.(true)} />
        <Button testID="ad-skip" label="Skip this time" kind="plain" onPress={() => announce?.(false)} />
      </Dialog>
      {showing ? <SponsorAd key={showing.eventId} ad={showing} /> : null}
    </>
  );
}

function SponsorAd({ ad }: { ad: ShowingAd }) {
  const c = ad.campaign;
  const skipAfter = useConfig((s) => s.config.ads.skipAfterSeconds);
  const [loaded, setLoaded] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const finished = useRef(false);

  // An ad that cannot load is dropped and never counted.
  useEffect(() => {
    if (loaded) { trackAd(ad, 'impression'); return; }
    const h = setTimeout(() => ad.close({ shown: false, completed: false }), LOAD_MS);
    return () => clearTimeout(h);
  }, [loaded, ad]);
  useEffect(() => {
    if (!loaded) return;
    const h = setInterval(() => setElapsed((e) => e + 1), 1000);
    return () => clearInterval(h);
  }, [loaded]);
  useEffect(() => {
    if (elapsed >= c.seconds && !finished.current) { finished.current = true; trackAd(ad, 'complete'); }
  }, [elapsed, c.seconds, ad]);

  const canClose = elapsed >= Math.min(skipAfter, c.seconds);
  const close = () => { if (canClose) ad.close({ shown: true, completed: finished.current }); };
  const fail = () => { if (!loaded) ad.close({ shown: false, completed: false }); };
  const visit = () => { if (c.clickUrl) { trackAd(ad, 'click'); void Linking.openURL(c.clickUrl).catch(() => {}); } };

  return (
    <Modal visible animationType="fade" onRequestClose={close} supportedOrientations={['portrait', 'landscape']} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaView testID="sponsor-ad" style={{ flex: 1, backgroundColor: '#000' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.l, minHeight: 56 }}>
          <Text v="strong" color="#FFFFFF">Advertisement</Text>
          {canClose ? <IconButton icon="close" label="Close ad" color="#FFFFFF" onPress={close} /> : <Text color="#FFFFFF">{loaded ? `Close in ${skipAfter - elapsed}` : ''}</Text>}
        </View>
        <Pressable accessibilityRole={c.clickUrl ? 'link' : 'image'} accessibilityLabel={`${c.sponsor}. ${c.headline}`} onPress={visit} style={{ flex: 1 }}>
          {c.kind === 'video' ? <AdVideo url={c.mediaUrl} onReady={() => setLoaded(true)} onError={fail} /> : <Image source={c.mediaUrl} style={{ flex: 1 }} contentFit="contain" onLoad={() => setLoaded(true)} onError={fail} />}
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: space.l, gap: space.m, flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 160 }}>
            <Text color="#A0A0A0" v="small">Sponsored by {c.sponsor}</Text>
            {c.headline ? <Text color="#FFFFFF" style={{ fontFamily: font.bold }}>{c.headline}</Text> : null}
          </View>
          {c.clickUrl ? <Button label="Visit" kind="primary" onPress={visit} /> : null}
          <IconButton icon="flag" label="Report this ad" color="#A0A0A0" onPress={() => { ad.close({ shown: loaded, completed: false }); router.push({ pathname: '/report', params: { kind: 'ad', target: c.id, content: `${c.sponsor}: ${c.headline}` } }); }} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}

function AdVideo({ url, onReady, onError }: { url: string; onReady: () => void; onError: () => void }) {
  const player = useVideoPlayer(url, (p) => { p.loop = false; p.muted = true; p.play(); });
  const cb = useRef({ onReady, onError });
  useEffect(() => { cb.current = { onReady, onError }; });
  useEffect(() => {
    const s = player.addListener('statusChange', ({ status }) => { if (status === 'readyToPlay') cb.current.onReady(); else if (status === 'error') cb.current.onError(); });
    return () => s.remove();
  }, [player]);
  return <VideoView player={player} style={{ flex: 1 }} contentFit="contain" nativeControls={false} />;
}
