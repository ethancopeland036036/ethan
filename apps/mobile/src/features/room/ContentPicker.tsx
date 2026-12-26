import { useMemo } from 'react';
import { View } from 'react-native';
import { buildPool, DIFFICULTIES, resolveCategories, toggleCategory, type ContentSelection, type Difficulty } from '@tpg/core';
import { useDecks } from '@/features/decks/store';
import { useIdentities } from '@/features/identities/store';
import { useConfig } from '@/features/remote/store';
import { Chip, Chips, Section, Text } from '@/ui/kit';
import { space } from '@/ui/theme';

const DIFF_LABEL: Record<Difficulty, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };

export function usePool(sel: ContentSelection) {
  const { identities, categories } = useIdentities();
  const decks = useDecks((s) => s.decks);
  return useMemo(() => buildPool(sel, identities, categories, decks), [sel, identities, categories, decks]);
}

/** Categories, difficulty and custom decks. Used by Quick Play and by rooms. */
export function ContentPicker({ value, onChange, extraCards = 0 }: { value: ContentSelection; onChange: (v: ContentSelection) => void; extraCards?: number }) {
  const all = useIdentities((s) => s.categories);
  const hidden = useConfig((s) => s.config.hiddenCategoryIds);
  const decks = useDecks((s) => s.decks);
  const categories = useMemo(() => all.filter((c) => !hidden.includes(c.id)), [all, hidden]);
  const on = useMemo(() => resolveCategories(value.categoryIds, categories), [value.categoryIds, categories]);
  const groups = useMemo(() => [...new Set(categories.map((c) => c.group))], [categories]);
  const count = usePool(value).length + extraCards;
  const mixedDiff = value.difficulties.length === 0 || value.difficulties.length === 3;
  const flipDiff = (d: Difficulty) => {
    const now = mixedDiff ? [] : value.difficulties;
    onChange({ ...value, difficulties: now.includes(d) ? now.filter((x) => x !== d) : [...now, d] });
  };
  return (
    <>
      <Section title="Difficulty">
        <Chips>
          {DIFFICULTIES.map((d) => <Chip key={d} label={DIFF_LABEL[d]} on={!mixedDiff && value.difficulties.includes(d)} onPress={() => flipDiff(d)} />)}
          <Chip label="Mixed" on={mixedDiff} onPress={() => onChange({ ...value, difficulties: [] })} />
        </Chips>
      </Section>
      {decks.length > 0 ? (
        <Section title="Your decks">
          <Chips>{decks.map((d) => <Chip key={d.id} label={`${d.name} (${d.cards.length})`} on={value.deckIds.includes(d.id)} onPress={() => onChange({ ...value, deckIds: value.deckIds.includes(d.id) ? value.deckIds.filter((x) => x !== d.id) : [...value.deckIds, d.id] })} />)}</Chips>
        </Section>
      ) : null}
      <Section title="Categories" right={<Text v="label" testID="pool-count" accessibilityLiveRegion="polite">{count.toLocaleString()} people</Text>}>
        <View style={{ gap: space.l }}>
          {groups.map((g) => (
            <View key={g} style={{ gap: space.s }}>
              {g !== 'Popular' ? <Text v="label">{g}</Text> : null}
              <Chips>{categories.filter((c) => c.group === g).map((c) => <Chip key={c.id} label={c.label} on={on.has(c.id)} onPress={() => onChange({ ...value, categoryIds: toggleCategory(value.categoryIds, c.id, categories) })} />)}</Chips>
            </View>
          ))}
        </View>
      </Section>
    </>
  );
}
