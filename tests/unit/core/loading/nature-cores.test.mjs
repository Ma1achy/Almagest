import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { loadWasm } from '../../helpers/wasm';
import { destination } from '../../../../tools/build/wasm.mjs';
import { failurePlaces } from '../../../../tools/checks/code/failures.mjs';
import { slopCounts } from '../../../../tools/checks/slop/index.mjs';

function missingExports(files, module) {
  const exported = new Set(WebAssembly.Module.exports(module).filter(e => e.kind === 'function').map(e => e.name));
  const missing = [];
  for (const [path, text] of files) {
    for (const [, name] of text.matchAll(/pub extern "C" fn (\w+)\(/g)) {
      if (!exported.has(name)) missing.push({ path, name });
    }
  }
  return missing;
}

test('a detached module leaves its exports out of the compiled maker', () => {
  const files = new Map([['detached.rs', 'pub extern "C" fn detached() {}']]);
  const module = new WebAssembly.Module(readFileSync('src/makers/land/local-ground/rivers.wasm'));
  expect(missingExports(files, module)).toEqual([{ path: 'detached.rs', name: 'detached' }]);
});

function checkCore(folder) {
  test(`${folder} keeps failure reasons and puts units in names`, () => {
    const files = new Map();
    for (const name of readdirSync(folder, { recursive: true })) {
      if (!name.endsWith('.rs') || name.includes('target/')) continue;
      const file = `${folder}/${name}`;
      files.set(file, readFileSync(file, 'utf8'));
    }
    expect(files.size).toBeGreaterThan(0);
    const name = readFileSync(`${folder}/Cargo.toml`, 'utf8').match(/^name = "([^"]+)"/m)[1];
    const { wasm } = destination(folder, name);
    const module = new WebAssembly.Module(readFileSync(wasm));
    expect(missingExports(files, module), 'Wire each export into the crate and rebuild the maker').toEqual([]);
    expect(failurePlaces(files), 'Return failures with ? or give the reason an invariant holds').toEqual([]);
    expect(slopCounts(files).found, 'Keep sources, credits and markers. Put units in names').toEqual([]);
  });
}

checkCore('src/makers/land/terrain/geology/rust');

test('only the WebAssembly build exports the geology opener under the system file function name', () => {
  const door = readFileSync('src/makers/land/terrain/geology/rust/src/door/mod.rs', 'utf8');
  expect(door).toMatch(/#\[cfg_attr\(target_arch = "wasm32", no_mangle\)\]\s*pub extern "C" fn open\(/);
});

checkCore('src/makers/land/local-ground/rivers');

function maker(path) {
  return loadWasm(path);
}

test('river records require a known site, complete points, a real shape and the right formation', () => {
  const c = maker('src/makers/land/local-ground/rivers.wasm');
  expect(c.about(31)).toBe(-1);
  expect(c.about(24)).toBe(-2);
  c.room(2);
  expect(c.ground(0, 2, 1)).toBe(-4);
  expect(c.fall(0, 1, 0)).toBe(-4);
  expect(c.cast(0, 0xffffffff, 8)).toBe(-3);
  expect(c.wall(0, 0, 0, 0, 1, 1, 2, 2, 1)).toBe(-5);
  expect(c.wide(0, 65536, 10)).toBe(-4);
  expect(c.ground(0, 1, 1)).toBe(0);
  expect(c.size()).toBe(8);
});

checkCore('src/kinds/cosmos/birth-disc/rust');

test('src/makers/life/alien/rock-world keeps offline rendering out of the maker', () => {
  for (const file of ['bvh']) {
    expect(existsSync('src/makers/life/alien/rock-world/rust/src/' + file + '.rs'), 'Keep the records and remove the unused renderer').toBe(false);
  }
});

function sendName(c, name) {
  const text = new TextEncoder().encode(name);
  const at = c.room(text.length);
  new Uint8Array(c.memory.buffer, at, text.length).set(text);
  return text.length;
}

test('rock requests check names, resolution and prepared geometry', () => {
  const c = maker('src/makers/life/alien/rock-world/core.wasm');
  expect(c.moves(1, 24)).toBe(-2);
  expect(c.high(0, 0, 1)).toBeNaN();
  expect(c.tone(0, 0, 0, 0, 0, 1)).toBe(-2);
  expect(c.land(sendName(c, 'absent'))).toBe(-1);
  expect(c.stand(sendName(c, 'hill'), 0)).toBe(-4);
  expect(c.stand(8, 1)).toBe(-4);
  const at = c.room(1);
  new Uint8Array(c.memory.buffer)[at] = 255;
  expect(c.land(1)).toBe(-4);
  expect(c.land(sendName(c, 'plain'))).toBe(0);
  expect(Number.isFinite(c.high(0, 0, 1))).toBe(true);
});

checkCore('src/makers/life/alien/rock-world/rust');

test('src/kinds/land/weather keeps offline rendering out of the maker', () => {
  for (const file of ['sunvol', 'fog', 'relief']) {
    expect(existsSync('src/kinds/land/weather/rust/src/' + file + '.rs'), 'Keep the records and remove the unused renderer').toBe(false);
  }
});

test('whole weather checks its world, site, sample strides and ring', () => {
  const c = maker('src/kinds/land/weather/weather.wasm');
  expect(c.whole_sky(0, 0)).toBe(-4);
  c.room(12);
  expect(c.whole_plans(99, 0)).toBe(-1);
  c.room(13);
  expect(c.whole_layers(0, 0)).toBe(-4);
  c.room(14);
  expect(c.whole_roof(0, 0, 0, 0)).toBe(-4);
  c.room(12);
  expect(c.whole_page(0, 0, 0, 99, 0, 1)).toBe(-3);
});

checkCore('src/kinds/land/weather/rust');

test('src/makers/life/alien-seas keeps offline rendering out of the maker', () => {
  for (const file of ['render', 'views', 'under', 'shore']) {
    expect(existsSync('src/makers/life/alien-seas/rust/planet-ocean/src/' + file + '.rs'), 'Keep the records and remove the unused renderer').toBe(false);
  }
});

test('alien seas reject invalid worlds, body records and unprepared ground', () => {
  const c = maker('src/makers/life/alien-seas/core.wasm');
  expect(c.sea_high(0, 0)).toBeNaN();
  expect(c.sea_tone(0, 0, 0, 0, 0, 1)).toBe(-2);
  expect(c.sea_facts(sendName(c, 'absent'))).toBe(-1);
  expect(c.sea_land(sendName(c, 'rafts@seed=bad'))).toBe(-4);
  expect(c.conditions(sendName(c, 'rafts@missing=1'))).toBe(-4);
  expect(c.isle_land(sendName(c, 'absent'))).toBe(-1);
  expect(c.isle_life(sendName(c, 'air'), 1)).toBe(-4);
  expect(c.life(sendName(c, 'rafts\ngirth:1,2'), 1)).toBe(-4);
  expect(c.all_sea_life(sendName(c, 'beast absent'), 1)).toBe(-1);
  expect(c.sea_facts(sendName(c, 'rafts'))).toBeGreaterThan(0);
});

checkCore('src/makers/life/alien-seas/rust');

test('the alien sea floor uses the requested ground without accessing a filesystem', () => {
  const floor = readFileSync('src/makers/life/alien-seas/rust/planet-ocean/src/dive/floor.rs', 'utf8');
  expect(floor).not.toContain('std::fs::');
});

test('src/makers/land/sea keeps offline rendering out of the maker', () => {
  for (const file of ['coast/draw', 'coast/spray', 'camera', 'under']) {
    expect(existsSync('src/makers/land/sea/rust/src/' + file + '.rs'), 'Keep the records and remove the unused renderer').toBe(false);
  }
});

test('sea requests require a plan, the selected band, a map and whole records', () => {
  const c = maker('src/makers/land/sea/core.wasm');
  expect(c.fill(0)).toBe(-2);
  expect(c.plan()).toBe(-2);
  expect(c.land_map()).toBe(-2);
  expect(c.foam_page(0)).toBe(-2);
  expect(c.land(8, 16)).toBe(-1);
  expect(c.coast(5, 1, 9, 1, 100, 32, 0, 0, 1)).toBe(-1);
  c.room(7);
  expect(c.glint(0, 0)).toBe(-4);
  expect(c.water(0, 0, 0, 0, 0)).toBe(-4);
  const sea = cells => c.sea(9.81, 9, 0, 500000, 48, 1e9, 7, cells, 1, 1);
  expect(sea(31)).toBe(-4);
  expect(sea(65536)).toBe(-4);
  expect(sea(16)).toBe(0);
  expect(c.foam(0, 9, 9, 0, 30, 400, 0, 0, 0, 0, 16, 1e-12)).toBe(-4);
  expect(c.amplitudes(1)).toBe(-3);
  expect(c.patches(1)).toBe(-3);
  expect(c.waves(0, 0, 1, 1, 1, 1)).toBe(-2);
  expect(c.fill(0)).toBe(0);
  expect(c.waves(0, 0, 1, 1, 1, 1)).toBe(0);
});

checkCore('src/makers/land/sea/rust');

test('src/makers/life/alien/sky keeps offline rendering out of the maker', () => {
  for (const file of ['living/sky', 'living/calm', 'alone']) {
    expect(existsSync('src/makers/life/alien/sky/rust/src/' + file + '.rs'), 'Keep the records and remove the unused renderer').toBe(false);
  }
});

test('island records require a known view, complete settings and plant names', () => {
  const c = maker('src/makers/life/alien/sky/isles.wasm');
  expect(c.camera(sendName(c, 'same'))).toBe(-1);
  expect(c.stand(sendName(c, 'wide'))).toBe(-2);
  expect(c.stand(sendName(c, 'wide\neye=1,2'))).toBe(-4);
  expect(c.stand(sendName(c, 'wide\nw=bad'))).toBe(-4);
  expect(c.plant_names(sendName(c, 'fern') + 1)).toBe(-4);
  expect(c.camera(sendName(c, 'wide'))).toBe(0);
});

checkCore('src/makers/life/alien/sky/rust');

test('island motion keeps only the modules used to place plants and flocks', () => {
  const base = 'src/makers/life/alien/sky/';
  expect(existsSync(base + 'rust/motion')).toBe(false);
  expect(readFileSync(base + 'rust/Cargo.toml', 'utf8')).toContain('rosse-motion = { path = "../../../fauna/motion/rust", default-features = false }');
  const modules = readdirSync(base + 'rust/src', { recursive: true }).filter(name => name.endsWith('.rs'))
    .flatMap(name => [...readFileSync(base + 'rust/src/' + name, 'utf8').matchAll(/rosse_motion::(\w+|\{[^}]+\})/g)]
      .flatMap(([, group]) => group.replace(/[{}]/g, '').split(',').map(item => item.trim().split('::')[0])));
  expect([...new Set(modules)].sort(), 'Keep the other movement models in fauna').toEqual(['group', 'math', 'plant', 'wind']);
});

test('the weather light check uses the same grid for every ray', () => {
  const look = readFileSync('src/kinds/land/weather/rust/src/light/look.rs', 'utf8');
  expect(look, 'Keep only the light calculation used by the maker').not.toMatch(/How::|enum How/);
});

test('river rows use no simulated thread or timer and the options are numbers', () => {
  const path = 'src/makers/land/local-ground/rivers/src/';
  expect(existsSync(path + 'alone.rs'), 'Visit each row directly in WASM').toBe(false);
  const options = readFileSync(path + 'surface/scenes2.rs', 'utf8');
  expect(options, 'Pass numeric settings to the river maker').not.toMatch(/\.parse\(\)\.ok\(\)/);
});

test('the sea keeps its sky sampler free of offline views', () => {
  const sky = readFileSync('src/makers/land/sea/rust/src/sky.rs', 'utf8');
  expect(sky, 'Sample the dome for the water surface').not.toMatch(/fn (view|veil)\(/);
});

test('weather calculations take their inputs from the maker', () => {
  const source = readFileSync('src/kinds/land/weather/rust/src/math.rs', 'utf8');
  expect(source, 'Keep weather independent of host settings').not.toContain('std::env::var');
});
