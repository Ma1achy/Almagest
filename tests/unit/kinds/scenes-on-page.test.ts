/** The list of scenes loads on a page: there no maker's file has come yet, and whoever asks one while the list is read breaks the whole list. Under Node alone that stays hidden, for a file is read at once. */
import { expect, it, vi } from 'vitest';

it('the list of scenes is read before any maker is there', async () => {
  const sent: string[] = [];
  vi.stubGlobal('document', {}); vi.stubGlobal('Worker', class {}); vi.stubGlobal('fetch', (u: URL) => { sent.push(String(u)); return new Promise(() => {}); });
  const { SCENES } = await import('../../../src/kinds/scenes');
  for (const [kind, all] of Object.entries(SCENES)) { expect(all.length, kind).toBeGreaterThan(0); for (const s of all) expect(s.name, kind).toBeTruthy(); }
  // Nor does reading it send for one.
  expect(sent).toEqual([]);
}, 120_000);
