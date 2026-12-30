import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { places } from '../../../../../../tools/checks/rules.mjs';
import { slopPlaces, repeatedPlaces } from '../../../../../../tools/checks/slop/index.mjs';
import { structurePlaces } from '../../../../../../tools/checks/moves/structure.mjs';
import { searchedTexts } from '../../../../../../tools/checks/slop/comments.mjs';

const LANE_DIRS = [
  'src/makers/shared/light',
  'src/engine/simulate/light',
  'src/makers/land/weather/lightning',
  'src/makers/shared/fire',
  'src/makers/life/light',
];

const REMOVED_KIND_FILES = [
  'src/makers/shared/light/adapters/fires.ts',
  'src/makers/shared/light/adapters/seas.ts',
  'src/makers/shared/light/adapters/ground.ts',
  'src/makers/shared/light/adapters/living-bodies.ts',
  'src/makers/shared/light/adapters/towns.ts',
  'src/makers/shared/light/adapters/swarms.ts',
  'src/makers/shared/light/adapters/worlds.ts',
];

const FORBIDDEN_KIND_DISPATCH = /\bswitch\s*\(\s*[\w.]*(?:fireKind|liquid|organism|driveKind|worldMake|hullMaterial|lantern|jellyfish|lavaKind|emitterKind)\b|===\s*['"](?:lantern|jellyfish|candle|firefly|campfire)['"]/;

function checkNoEmitterKindDispatch(path, source) {
  const clean = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  const m = FORBIDDEN_KIND_DISPATCH.exec(clean);
  if (!m) return [];
  return [`${path}: branches on emitter kind '${m[0]}'. Put optical, thermal, excited-band and time-course data in an EmitterRecord instead.`];
}

it('catches planted kind-dispatch in emitter law, removes legacy kind files, and passes all lane files with zero new rules or slop violations', () => {
  expect(checkNoEmitterKindDispatch('planted.ts', "if (x === 'lantern') return 1;")).toHaveLength(1);
  expect(checkNoEmitterKindDispatch('planted.ts', 'switch (r.fireKind) { case "hearth": break; }')).toHaveLength(1);
  expect(checkNoEmitterKindDispatch('clean.ts', 'export function emitterGives(record) { return record.areaM2; }')).toEqual([]);

  for (const gone of REMOVED_KIND_FILES) {
    expect(existsSync(gone), `${gone} should be removed`).toBe(false);
  }

  const inScope = path =>
    path === 'src/makers/land/weather/gives.ts' ||
    (LANE_DIRS.some(dir => path.startsWith(dir + '/')) && !path.includes('/lens/'));

  const files = new Map();
  const laneFiles = [];
  for (const name of readdirSync('src', { recursive: true })) {
    const path = 'src/' + name;
    if (!/\.(ts|wgsl|json)$/.test(path)) continue;
    if (inScope(path)) {
      const content = readFileSync(path, 'utf8');
      files.set(path, content);
      laneFiles.push([path, content]);
    } else if (!path.endsWith('/plug.ts')) {
      files.set(path, '');
    }
  }
  const existing = JSON.parse(readFileSync('tools/checks/rules.json', 'utf8'));
  const checked = places(files);
  const fresh = checked
    .filter(f => inScope(f.file))
    .filter(f => !existing.some(e => e.rule === f.rule && e.key === f.key));
  expect(fresh.map(f => `${f.rule} ${f.file}:${f.line} ${f.what}`)).toEqual([]);

  const searched = searchedTexts(process.cwd());
  const slop = [];
  const kindFaults = [];
  for (const [path, content] of laneFiles) {
    if (!path.endsWith('.ts')) continue;
    for (const s of slopPlaces(path, content, searched)) {
      slop.push(`${s.rule} ${s.file}:${s.line}`);
    }
    if (path.includes('/emit/') || path.includes('/feeds/') || path.includes('/fire/') || path.includes('/lightning/') || path.includes('/life/light/')) {
      kindFaults.push(...checkNoEmitterKindDispatch(path, content));
    }
  }
  expect(slop).toEqual([]);
  expect(kindFaults).toEqual([]);

  const repeats = repeatedPlaces(laneFiles.filter(([p]) => p.endsWith('.ts')));
  expect(repeats).toEqual([]);

  const struct = structurePlaces(new Set(laneFiles.map(([p]) => p)))
    .filter(f => LANE_DIRS.some(dir => f.file === dir || f.file.startsWith(dir + '/')));
  expect(struct).toEqual([]);
  expect(existsSync('src/makers/shared/light/adapters/emit/law.ts')).toBe(true);
});
