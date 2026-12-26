import { expect, it } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { StarAt } from '../../../src/names/where';
import { LAW_KEYS, LAWS } from '../../../src/universe/common';
import { READY, UniversePage, lawText } from '../../../src/ui/universe-page';
import { STARS, worldsNear } from '../../../src/ui/worlds-near';
import type { NearPort } from '../../../src/ui/world-preview';
import { png, rig } from './rig';

/** Stars as a galaxy's disc has them, more or less: the makers ask no more of them. */
const stars: StarAt[] = Array.from({ length: 2 * STARS }, (_, i) => ({ seed: 1000 + 7919 * i, at: [1.6 + i * 1e-4, 0, 0], light: [.02, .1, .5, 1, 2][i % 5]!, age: 1 + i % 9, metals: -.3 + (i % 7) * .08 }));
const plain = { imagined: 0, peoples: 0 };
const settled = () => new Promise(done => setTimeout(done, 10));
async function more(w = 756, h = 473) {
  const r = rig(w, h), { m, engine: e } = r; m.attach(e); Object.assign(r.session, { beginUniverse: () => Promise.resolve() }); e.starsNear = most => stars.slice(0, most); m.menu!.begin();
  Object.assign(r.session.renderer, { sceneState: () => 'shown' });
  m.universe = new UniversePage(m, (): NearPort => ({
    onmessage: null, terminate() {},
    postMessage(job) { this.onmessage!(new MessageEvent('message', { data: worldsNear(job.stars, job.how) })); },
  }));
  m.open('universe', {}, true); m.rows(); m.universe!.draft!.seed = 20713; m.touch(); r.clock.now += 1000; m.tick(); await settled(); m.open('causes', {}, true);
  return { ...r, row: (id: string) => m.rows().find(x => x.id === id)! };
}

it('makes other worlds of the same stars, and fewer or more of them', () => {
  const t0 = performance.now(), ours = worldsNear(stars, plain), ms = performance.now() - t0; console.log(`${STARS} systems in ${Math.round(ms)} ms`, JSON.stringify({ ...ours, worlds: ours.worlds.length }));
  expect(ours.stars).toBe(STARS); expect(ours.planets).toBeGreaterThan(STARS / 4); expect(worldsNear(stars, { ...plain })).toEqual(ours);
  const none = worldsNear(stars, { ...plain, planets: 0 }); expect(none).toMatchObject({ stars: STARS, planets: 0, worlds: [] });
  expect(worldsNear(stars, { ...plain, planets: 2 }).planets).toBeGreaterThan(ours.planets); expect(worldsNear(stars, { ...plain, metals: .5 }).giants).toBeGreaterThan(worldsNear(stars, { ...plain, metals: -1 }).giants); expect(worldsNear(stars, { ...plain, wet: 0 }).seas).toBeLessThan(ours.seas);
});
it('has a line for each cause, says which are not ours, and keeps them in the record', async () => {
  const { m, engine: e, row, press, session, clock } = await more();
  expect(m.rows().map(r => r.name)).toEqual(['Kind', 'Cosmos', 'Galaxies', 'Stars and worlds', 'Life']);
  expect(row('ready').text).toBe('Like ours');
  expect(m.rows().some(r => r.lit)).toBe(false);
  const was = m.universe!.worlds()!;
  press('row-group-stars');
  row('law-planets').set!(0);
  expect(row('law-planets')).toMatchObject({ text: '0×', lit: true });
  m.esc();
  expect(row('ready').text).toBe('Own');
  expect(row('group-stars').lit).toBe(true);
  expect(m.universe!.worlds()).toBe(was);
  clock.now += 200; m.tick(); await settled();
  expect(m.universe!.worlds()!.planets).toBe(0);
  expect(was.planets).toBeGreaterThan(0);
  expect(m.universe!.warns()).toEqual(['No planets, so no life']);
  const ids: string[] = [];
  for (const group of ['cosmos', 'galaxies', 'stars']) {
    press('row-group-' + group);
    ids.push(...m.rows().map(r => r.id));
    for (const k of LAW_KEYS.filter(k => row('law-' + k))) {
      row('law-' + k).set!(1); row('law-' + k).step!(1);
      expect(row('law-' + k).share).toBe(1);
      expect(row('law-' + k).type!('x')).toBe(false);
      expect(row('law-' + k).type!(String(LAWS[k].usual))).toBe(true);
      expect(row('law-' + k).lit).toBe(false);
    }
    m.esc();
  }
  expect(ids.sort()).toEqual(LAW_KEYS.map(k => 'law-' + k).sort());
  press('row-group-life');
  expect(m.rows().map(r => r.id)).toEqual(['common-imagined', 'common-peoples']);
  m.esc();
  press('row-group-stars');
  expect(row('law-metals').type!('-0,4')).toBe(true); expect(row('law-metals').text).toBe('-0.4 dex'); expect(lawText('metals', .2)).toBe('+0.2 dex');
  m.esc();
  for (let i = 0; i < READY.length; i++) { row('ready').step!(1); expect(READY.map(x => x[0])).toContain(row('ready').text); } while (row('ready').text !== 'Crowded') row('ready').step!(1);
  m.esc(); expect(m.page!.id).toBe('universe'); expect(row('causes').text).toBe('Crowded'); press('row-create'); if (!m.universe!.making && m.outside) press('row-create'); await settled();
  expect(e.shelf.list[0]).toMatchObject({ seed: 20713, planets: 2, metals: .3 }); expect(session.obs).toMatchObject({ planets: 2, metals: .3 }); expect(e.common).toMatchObject({ planets: 2 });
});
it('fits every size', async () => {
  { const { m, draw, press } = await more(260, 563); press('row-group-stars'); draw(); expect(m.rows().map(r => r.name)).toContain('Heavy elements'); }
  for (const [w, h, name] of [[756, 473, 'wide'], [260, 563, 'phone'], [563, 260, 'low'], [378, 236, 'least']] as const) for (const [k, set] of READY) {
    const r = await more(w, h); while (r.row('ready').text !== k) r.row('ready').step!(1); void set; r.draw(); r.clock.now += 200; r.m.tick(); await settled(); const l = r.draw(); for (const z of l.zones) expect(z.x >= 0 && z.x + z.w <= w && z.y >= 0 && z.y + z.h <= h, `${name}: ${z.id}`).toBe(true);
    if (k === 'Like ours') for (const group of ['cosmos', 'galaxies', 'stars', 'life']) {
      r.press('row-group-' + group);
      const page = r.draw();
      for (const z of page.zones) expect(z.x >= 0 && z.x + z.w <= w && z.y >= 0 && z.y + z.h <= h, name + ' ' + z.id).toBe(true);
      if (process.env.SHEETS) {
        mkdirSync(process.env.SHEETS, { recursive: true });
        writeFileSync(`${process.env.SHEETS}/causes-${name}-${group}.png`, png(r.dots));
      }
      r.m.esc();
    }
    r.m.choose(0); r.draw();
    if (process.env.SHEETS) { mkdirSync(process.env.SHEETS, { recursive: true }); writeFileSync(`${process.env.SHEETS}/causes-${name}-${k.toLowerCase().replace(' ', '-')}.png`, png(r.dots)); }
  }
});
