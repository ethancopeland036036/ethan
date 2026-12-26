import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { DECK_LIMITS } from '@tpg/core';

/** Lets the player choose a text, CSV or backup file. null = cancelled. */
export async function pickTextFile(): Promise<string | null> {
  const r = await DocumentPicker.getDocumentAsync({ type: ['text/*', 'application/json', 'application/csv', 'application/vnd.ms-excel', 'public.comma-separated-values-text'], copyToCacheDirectory: true, base64: false });
  if (r.canceled) return null;
  const a = r.assets[0]!;
  if ((a.size ?? 0) > DECK_LIMITS.importBytes * 20) throw new Error('TOO_BIG');
  if (Platform.OS === 'web') return a.file!.text();
  const f = new File(a.uri);
  try { return await f.text(); } finally { try { f.delete(); } catch { /* the system clears its cache */ } }
}

export async function exportFile(name: string, text: string, mimeType: string): Promise<void> {
  const safe = name.replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '') || 'deck';
  if (Platform.OS === 'web') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mimeType }));
    a.download = safe;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return;
  }
  const f = new File(Paths.cache, safe);
  if (f.exists) f.delete();
  f.create();
  f.write(text);
  await Sharing.shareAsync(f.uri, { mimeType, dialogTitle: safe });
}
