import { SUPPORTED_LOCALES } from '@termin/domain';
import { describe, expect, it } from 'vitest';
import { SPEECH_TAGS, TextPassthrough } from './index.js';

describe('TextPassthrough', () => {
  const t = new TextPassthrough();
  it('passes text both ways', async () => {
    expect(await t.transcribe({ kind: 'text', text: 'привіт' })).toEqual({
      text: 'привіт',
      confidence: 1,
      latencyMs: 0,
    });
    expect(await t.synthesize('Hallo')).toEqual({
      output: { kind: 'text', text: 'Hallo' },
      latencyMs: 0,
    });
  });
  it('refuses audio rather than pretending', async () => {
    await expect(
      t.transcribe({ kind: 'audio', mimeType: 'audio/wav', data: new Uint8Array() }),
    ).rejects.toBeInstanceOf(TypeError);
  });
});

it('has a speech tag for every locale', () => {
  for (const l of SUPPORTED_LOCALES) expect(SPEECH_TAGS[l]).toMatch(/^[a-z]{2}-[A-Z]{2}$/);
});
