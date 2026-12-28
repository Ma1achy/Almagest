import { expect, it, vi } from 'vitest';

it('the list of scenes is read before any maker is there', async () => {
  const sent: string[] = [];
  vi.stubGlobal('document', {}); vi.stubGlobal('Worker', class {}); vi.stubGlobal('fetch', (u: URL) => { sent.push(String(u)); return new Promise(() => {}); });
  const { SCENES } = await import('../../../../../src/kinds/shared/registry/scenes');
  for (const [kind, all] of Object.entries(SCENES)) { expect(all.length, kind).toBeGreaterThan(0); for (const s of all) expect(s.name, kind).toBeTruthy(); }
  expect(sent).toEqual([]);
}, 120_000);
