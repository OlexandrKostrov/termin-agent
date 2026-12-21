import { ScriptedLlm } from '@termin/llm';
import { describe, expect, it } from 'vitest';
import { TranslationRejected, translate } from './translator.js';

describe('translate', () => {
  it('masks facts, sends the language pair and restores the facts', async () => {
    const llm = new ScriptedLlm({
      translate: [{ translation: 'Hausarzt nächste Woche nach ⟦1⟧' }],
    });
    const t = await translate(llm, { text: 'GP next week after 15:00', from: 'en', to: 'de' });
    expect(t.text).toBe('Hausarzt nächste Woche nach 15:00');
    expect(t.protectedSpans).toBe(1);
    const sent = JSON.parse(llm.calls[0]?.messages[0]?.content ?? '{}') as Record<string, string>;
    expect(sent).toEqual({
      source_language: 'English',
      target_language: 'German',
      text: 'GP next week after ⟦1⟧',
    });
  });

  it('rejects a translation that dropped a fact', async () => {
    const llm = new ScriptedLlm({
      translate: [{ translation: 'Hausarzt nächste Woche nachmittags' }],
    });
    const run = translate(llm, { text: 'GP after 15:00', from: 'en', to: 'de' });
    await expect(run).rejects.toBeInstanceOf(TranslationRejected);
    await expect(run).rejects.toMatchObject({ problems: [{ kind: 'missing', marker: '⟦1⟧' }] });
  });

  it('passes German through without calling the model', async () => {
    const llm = new ScriptedLlm({});
    const t = await translate(llm, { text: 'nach 15 Uhr', from: 'de', to: 'de' });
    expect(t.text).toBe('nach 15 Uhr');
    expect(llm.calls).toHaveLength(0);
  });

  it('protects extra terms such as the patient name', async () => {
    const llm = new ScriptedLlm({ translate: [{ translation: 'Ich bin ⟦1⟧' }] });
    const t = await translate(llm, {
      text: 'Я Олена',
      from: 'uk',
      to: 'de',
      protectTerms: ['Олена'],
    });
    expect(t.text).toBe('Ich bin Олена');
  });
});
