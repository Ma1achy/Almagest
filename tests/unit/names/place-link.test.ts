import { expect, it } from 'vitest';
import { encodeStateToHash } from '../../../src/engine/export';
import { fromSaved, placeHash, readHash, readPlace, toText, writePlace } from '../../../src/names/place';
import { linkBytes } from '../../../src/names/place-link';
import { defaultSessionState } from '../../../src/session/renderer-session';
import { rig } from '../interface/rig';

it('compresses the full record losslessly for a shared view, an edit and a different preset', () => {
  const { engine } = rig(720, 450);
  const state = defaultSessionState(1512, 860, 'spiral');
  state.camera = { ...state.camera, mode: 'fly', flyPos: [1, 2, 3], flyQuat: [.123, .43, .5, Math.sqrt(1 - .123 ** 2 - .43 ** 2 - .5 ** 2)] };
  const saved = () => ({ hash: encodeStateToHash({ version: 'galaxy-jepa-s0-v5', ...state }, true), moment: '-1' });
  const ordinary = saved();
  state.params.dust = 1.123456789012345;
  for (const view of [ordinary, saved(), engine.saved()]) {
    const r = fromSaved(view, 'spiral')!, bytes = writePlace(r, 'whole'), link = placeHash(r);
    console.log('view link characters', { before: 4 + toText(bytes).length, after: link.length });
    if ('name' in view) expect(link.length).toBeLessThan(200);
    expect(link.length).toBeLessThan(bytes.length);
    expect(linkBytes(link)).toEqual(bytes);
    expect(readHash(link)).toEqual(readPlace(bytes));
    expect(readHash('#at=' + toText(bytes))).toEqual(readHash(link));
    expect(readHash(link.slice(0, -4))).toBeNull();
  }
  engine.loadScene('antennae_merger');
  const r = fromSaved(engine.saved(), 'antennae_merger')!;
  expect(linkBytes(placeHash(r))).toEqual(writePlace(r, 'whole'));
});

it('refuses references outside a link, truncated runs and excessive expansion', () => {
  for (const data of [[128, 0, 0], [128, 255, 255], [127], [255, 0, 1], [254, 1], Array(20).fill([255, 0, 1, 255, 255]).flat()]) {
    const input = Uint8Array.from([0x42, 0, 0, 0, 0, 7, ...new Uint8Array(8), ...data]);
    expect(linkBytes('#at=' + toText(input))).toBeNull();
  }
});

it('reads the original compressed v5 view independently of later presets', () => {
  const link = '#at=Qm8ADRoUQTwAABH5EDOfsE4EqdA7QgAAAAABgAAFAQBggAAFBwy_esKrhc6TgQASkgABAUJclwAdgwABCFsiI3N0YXRlPf8ONQEb_w4jAMSODvn_DjUC0IkN86EORJAOOYUOWf8LLwNqkgp3wgrTqgq9mguIlgu-lQvxnQu73hKbjQAjACz-QCLzrM8-I9wALP5ALG2DNt01yooSm4IRbYoSmP6_5XzkzKmIvQAs_j_Wz7xybqvngBKsADH-QxmTqKbAdESAABX-QzayTDvQP8emEpn-QCCFO_fbQiiTEpn-QBR64UeuFHiJEqf-QCEzMzMzMzKEErcANYAKAIEStwE4Nq4StwUiaW5maW6ABJXRErEEMSwyLDOAABGSEor_EmgAhIkAkP8NiQDFASIsgQG9hAF9AFuPAvr-v9bPvHJuq-eAFZKLAvqAFZKOAvmBAF7-QEt_______4EXTogveU';
  const place = readHash(link);
  expect(place?.missing).toEqual([]);
  expect(place?.record.camera.offset).toEqual([1, 2, 3]);
  expect(place?.record.state).toMatch(/^#state=/);
});
