import { create } from 'zustand';
import type { ContentSelection, Rules } from '@tpg/core';
import { usePrefs } from '@/features/prefs/store';
import { useConfig } from '@/features/remote/store';
import { useRoom } from './store';

/** What the host is editing, shared by the setup and rules screens until it is saved. */
interface Draft { rules: Rules; selection: ContentSelection; decksChanged: boolean; editing: boolean }
export const useDraft = create<Draft>(() => ({ rules: useConfig.getState().config.defaultRules, selection: usePrefs.getState().selection, decksChanged: false, editing: false }));

export function openDraft(): void {
  const room = useRoom.getState().room;
  const p = usePrefs.getState();
  if (!room) return useDraft.setState({ rules: p.rules ?? useConfig.getState().config.defaultRules, selection: p.selection, decksChanged: true, editing: false });
  useDraft.setState({
    rules: room.rules, editing: true, decksChanged: false,
    // Deck names stay on the phone that owns them, so only show the choice if this phone sent them.
    selection: { categoryIds: room.categoryIds, difficulties: room.difficulties, deckIds: room.customCards > 0 ? p.selection.deckIds : [] },
  });
}
