import { valueOf } from '../value';
import { expect, it } from 'vitest';
import { encodeStateToHash } from '../../../../src/engine/render/frame/export';
import { placeHash, readHash, toText, writePlace } from '../../../../src/names/place/index';
import { fromSaved } from '../../../../src/names/place/photograph';
import { linkBytes, linkText } from '../../../../src/names/place/link';
import { readSystem } from '../../../../src/session/star-systems/system';
import { PLACES } from '../../../../src/ui/place/index';
import { scenarioState } from '../../engine/run/config/scenario-state';

it('refuses references outside a link, truncated runs and excessive expansion', () => {
  for (const data of [[128, 0, 0], [128, 255, 255], [127], [255, 0, 1], [254, 1], Array(20).fill([255, 0, 1, 255, 255]).flat()]) {
    const input = Uint8Array.from([0x42, 0, 0, 0, 0, 7, ...new Uint8Array(8), ...data]);
    expect(linkBytes('#at=' + toText(input))).toBeNull();
  }
});

it('saves a longer repeat one byte past a short match without losing the prefix', () => {
  const bytes = new TextEncoder().encode('Xabc123!abcdefghijklmnopqrst?Xabcdefghijklmnopqrst');
  const text = linkText(bytes, undefined);
  // source: 5 header bytes, 1 literal tag, 30 literals and one 3-byte match in base64url.
  expect(text.length).toBeLessThanOrEqual(52);
  expect(linkBytes('#at=' + text)).toEqual(bytes);
});

it('encodes a saved place from a byte range within a larger buffer', () => {
  const hash = encodeStateToHash({ version: 'galaxy-jepa-s0-v5', ...scenarioState(720, 450, 'spiral') }, true);
  const record = fromSaved({ hash, moment: '0' }, 'spiral')!;
  const bytes = valueOf(writePlace(record, 'whole'));
  const buffer = new Uint8Array(bytes.length + 16);
  buffer.set(bytes, 7);
  const text = linkText(buffer.subarray(7, 7 + bytes.length), record.state);
  expect(text).toBe(linkText(bytes, record.state));
  expect(linkBytes('#at=' + text)).toEqual(bytes);
});

it('reads the original compressed v5 view independently of later presets', () => {
  const link = '#at=Qm8ADRoUQTwAABH5EDOfsE4EqdA7QgAAAAABgAAFAQBggAAFBwy_esKrhc6TgQASkgABAUJclwAdgwABCFsiI3N0YXRlPf8ONQEb_w4jAMSODvn_DjUC0IkN86EORJAOOYUOWf8LLwNqkgp3wgrTqgq9mguIlgu-lQvxnQu73hKbjQAjACz-QCLzrM8-I9wALP5ALG2DNt01yooSm4IRbYoSmP6_5XzkzKmIvQAs_j_Wz7xybqvngBKsADH-QxmTqKbAdESAABX-QzayTDvQP8emEpn-QCCFO_fbQiiTEpn-QBR64UeuFHiJEqf-QCEzMzMzMzKEErcANYAKAIEStwE4Nq4StwUiaW5maW6ABJXRErEEMSwyLDOAABGSEor_EmgAhIkAkP8NiQDFASIsgQG9hAF9AFuPAvr-v9bPvHJuq-eAFZKLAvqAFZKOAvmBAF7-QEt_______4EXTogveU';
  const place = readHash(link);
  expect(place?.record.world).toBe(3);
  expect(place?.missing).toEqual(['world']);
  expect(place?.record.camera.offset).toEqual([1, 2, 3]);
  expect(place?.record.state).toMatch(/^#state=/);
});

it('reads every listed system back from its own place, even at the clock limits', () => {
  const view = { hash: encodeStateToHash({ version: 'galaxy-jepa-s0-v5', ...scenarioState(720, 450, 'spiral') }, true), moment: '0' };
  for (const { id, system } of PLACES) for (const moment of [-(1n << 95n), (1n << 95n) - 1n]) {
    const saved = { ...view, system, moment: String(moment) };
    const record = fromSaved(saved, 'spiral')!;
    const place = readHash(valueOf(placeHash(record)));
    expect(record.system, id).toBeDefined();
    expect(place?.record.system, id).toEqual(readSystem(system));
    expect(place?.record.moment, id).toBe(moment);
    expect(place?.record.state, id).toBe(saved.hash);
    if (system.fed) {
      const compact = readHash(valueOf(placeHash(record, 'core')));
      expect(compact?.record.system, id).toMatchObject({ mass: system.mass, fed: system.fed });
      expect(compact?.record.system, id).toHaveProperty('seed', system.seed);
      expect(typeof compact?.record.system === 'object' && compact.record.system.disc, id).toBe(system.disc);
    }
  }
});
