import { View } from 'react-native';
import { formatRuleValue, RULE_DEFS, RULE_GROUPS, RULE_KEYS, type RuleKey, type Rules } from '@tpg/core';
import { Chip, Chips, Section, Stepper, Text, Toggle } from '@/ui/kit';
import { space } from '@/ui/theme';

/** Built entirely from RULE_DEFS: a rule added there appears here with no other change. */
export function RulesEditor({ rules, onChange }: { rules: Rules; onChange: (r: Rules) => void }) {
  const set = (k: RuleKey, v: unknown) => onChange({ ...rules, [k]: v } as Rules);
  return (
    <>
      {RULE_GROUPS.map((g) => (
        <Section key={g} title={g}>
          <View style={{ gap: space.l }}>
            {RULE_KEYS.filter((k) => RULE_DEFS[k].group === g && (RULE_DEFS[k].when?.(rules) ?? true)).map((k) => {
              const d = RULE_DEFS[k];
              const v = rules[k];
              if (d.type === 'bool') return <Toggle key={k} label={d.label} help={d.help} value={v as boolean} onChange={(x) => set(k, x)} />;
              if (d.type === 'enum') return (
                <View key={k} style={{ gap: space.s }} accessibilityRole="radiogroup" accessibilityLabel={d.label}>
                  <Text>{d.label}</Text>
                  <Chips>{d.options.map((o) => <Chip key={o.value} role="radio" label={o.label} on={v === o.value} onPress={() => set(k, o.value)} />)}</Chips>
                </View>
              );
              return (
                <View key={k} style={{ gap: space.s }}>
                  <View><Text>{d.label}</Text>{d.help ? <Text v="small">{d.help}</Text> : null}</View>
                  <Chips>{d.choices.map((c) => <Chip key={c} role="radio" label={formatRuleValue(d, c)} on={v === c} onPress={() => set(k, c)} />)}</Chips>
                  <Stepper label={d.label} value={v as number} text={formatRuleValue(d, v)} min={d.min} max={d.max} step={d.unit === 'seconds' ? 30 : 1} onChange={(n) => set(k, n)} />
                </View>
              );
            })}
          </View>
        </Section>
      ))}
    </>
  );
}
