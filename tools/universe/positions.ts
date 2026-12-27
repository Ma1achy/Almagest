import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { deserialize } from 'node:v8';
import { divideSky, Picture } from '../../src/session/sky-picture';
import { unpackSky } from '../../src/universe/first-sky';
import { Found, FADE_IN_MS } from '../../src/universe/found';
import { ETA_NOW } from '../../src/universe/cosmology';
import { HOME } from '../../src/universe/home';
import type { Address, Cone, FarEntries, Vec3 } from '../../src/universe/interface';
import { HEADER_BYTES, keyOf, SKY_ROOM, type View } from '../../src/universe/sky';
import { FIELD_PIXELS, FIELD_SEARCH_R, FIELD_SIDE_DEG, FIELD_DEPTH_R, MARK_COLOURS, SKY_MAP_R, fieldReport, wholeSky } from '../../src/universe/field-survey';

// source: hst_acs_bvi in makers/galaxy/survey-presets.gen.ts.
const waves = [.797339, .580926, .434162];
const eye: Vec3 = [0,0,0], side = FIELD_PIXELS;
const view: View = { width: side, height: side, focal: side / 2 / Math.tan(FIELD_SIDE_DEG * Math.PI / 360),
  rotation: [1,0,0,0,1,0,0,0,1], axes: [[1,0,0],[0,1,0],[0,0,1]], eye };
const shipped = unpackSky(readFileSync(process.argv[2] ?? 'src/universe/first-sky.bin'));
for (const seed of [1,2,3]) {
  const file = `out/deep-survey${seed === 1 ? '' : '-' + seed}.bin`;
  const home = seed === 1 && shipped.looks.some(l => l.magnitude >= FIELD_DEPTH_R);
  if (!home && !existsSync(file)) continue;
  const sample: { cone: Cone; host: Address; answers: FarEntries[] } | undefined = home ? undefined : deserialize(readFileSync(file));
  const host = keyOf(sample?.host ?? HOME), from = sample?.cone.origin ?? shipped.from;
  let now = 0;
  const store = new Found(from, () => now);
  for (const answer of sample?.answers ?? [shipped.entries]) store.add(answer, eye);
  now = FADE_IN_MS;
  const list = [...store.list], hidden = new Set([host]);
  const split = divideSky(list, store, 0, list.map((_, i) => i), hidden, eye, view.focal, FIELD_DEPTH_R, true);
  const picture = new Picture();
  picture.draw(view, list, { ...split, key: host }, hidden, waves, HEADER_BYTES / 16, { key: '', nmgyPerArcsec2: [0,0,0] },
    FIELD_SEARCH_R, SKY_ROOM, { key: host, middle: eye, unitMpc: .001, reach2: 1 });
  const { meanNmgyPerArcsec2, ...report } = fieldReport(picture.inspect()!);
  console.log(seed, host, report.listed, report.drawn, report.forms, 'profile limit', picture.limited, report.bins.map(b => b.count));
  if (!home) continue;
  const allSky = wholeSky(list, eye, host, SKY_MAP_R);
  console.log('all sky', allSky.length);
  writeFileSync('out/deep-field.json', JSON.stringify({ ...report, seed, host, from, etaMpc: ETA_NOW, mapLimitR: SKY_MAP_R, allSky, colours: MARK_COLOURS }));
}
