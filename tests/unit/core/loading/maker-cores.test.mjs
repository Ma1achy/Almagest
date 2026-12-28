import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { loadWasm } from '../../helpers/wasm';
import { failurePlaces } from '../../../../tools/checks/code/failures.mjs';
import { slopPlaces } from '../../../../tools/checks/slop/index.mjs';

const source = path => readFileSync('src/makers/' + path, 'utf8');
function maker(path) {
  return loadWasm('src/makers/' + path + '.wasm', { env: { land: () => 0 } });
}

function checked(path) {
  test(`${path} keeps Rust failures and comments off the exception lists`, () => {
    const dir = 'src/makers/' + path + '/';
    const files = readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.rs')).map(f => dir + f);
    expect(files.length).toBeGreaterThan(0);
    const sources = new Map(files.map(f => [f, readFileSync(f, 'utf8')]));
    expect(failurePlaces(sources)).toEqual([]);
    expect([...sources].flatMap(([file, text]) => slopPlaces(file, text))).toEqual([]);
  });
}

test('cast grows bodies from bundled records without native caches, worker threads or picture writers', () => {
  const dir = 'life/fauna/cast/rust/';
  expect(source(dir + 'body/src/lib.rs')).not.toContain('mod out;');
  expect(source(dir + 'body/src/body.rs')).not.toMatch(/BODY_KEEP|BODY_NEAR|std::fs/);
  expect(source(dir + 'cousins/Cargo.toml')).toContain('animals = { path = "../animals" }');
  expect(readdirSync('src/makers/' + dir + 'cousins')).not.toContain('legs');
  expect(source(dir + 'animals/src/out.rs')).not.toContain('fn write(');
  expect(source(dir + 'animals/src/features/skin.rs')).not.toContain('std::thread');
  for (const sub of ['animals', 'cousins']) {
    expect(source(dir + sub + '/src/cast.rs')).not.toContain('fn read(');
  }
  for (const file of ['feathers/src/plume', 'creatures/src/place', 'reptiles/src/geo']) {
    expect(source(dir + file + '.rs')).not.toContain('std::thread');
  }
});

test('cast leaves out the offline reports, option tracking and unused shading calculations', () => {
  expect(source('life/fauna/cast/rust/feathers/src/plume.rs')).not.toMatch(/\bfn (?:strips|bytes|barb_of)\(/);
  expect(source('life/fauna/cast/rust/body/src/body.rs')).not.toMatch(/\bfn weigh\(/);
  expect(source('life/fauna/cast/rust/reptiles/src/geo.rs')).not.toMatch(/\bfn (?:box3|knots)\(/);
  expect(source('life/fauna/cast/rust/reptiles/src/shade.rs')).not.toMatch(/\bfn (?:is_near|ggx|vis)\(/);
  expect(source('life/fauna/cast/rust/creatures/src/world.rs')).not.toMatch(/\bfn (?:unfit|line)\(/);
  expect(source('life/fauna/cast/rust/creatures/src/kin/kin.rs')).not.toMatch(/\bfn top_speed\(/);
  expect(source('life/fauna/cast/rust/creatures/src/form.rs')).not.toMatch(/\bfn smooth01\(/);
  expect(source('life/fauna/cast/rust/cousins/src/nums.rs')).not.toMatch(/\bfn unread\(|self\.asked/);
});

checked('life/fauna/cast/rust');

test('cast rejects bad options and missing records before growth, and can still serve a record', () => {
  const c = maker('life/fauna/cast/core');
  function ask(name, text) {
    const bytes = new TextEncoder().encode(text);
    const ptr = c.room(bytes.length);
    new Uint8Array(c.memory.buffer, ptr, bytes.length).set(bytes);
    return c[name](bytes.length, 0);
  }
  expect(ask('grow', 'animal=a\nanimal a kind=absent')).toBe(-1);
  expect(ask('grow', 'animal=a\nanimal a at=0')).toBe(-4);
  expect(ask('grow', 'animal=a film=4\nanimal a')).toBe(-4);
  expect(ask('grow', 'animal=a\nanimal a\nbend a tail bad')).toBe(-4);
  expect(ask('furred', 'animal=a\nanimal a')).toBe(-4);
  expect(ask('furred', 'animal=a\nanimal a kind=red-deer pose=absent')).toBe(-1);
  expect(ask('breed', 'world=lyre seed=bad')).toBe(-4);
  expect(ask('stand', 'world=lyre fine=NaN')).toBe(-4);
  expect(ask('swims', 'n=bad')).toBe(-4);
  expect(ask('cousin', '0 1 2 3 0\ndoe look 0 0 0 1 g=x')).toBe(-4);
  expect(ask('cousin', '0 1 2 3 0\ndoe look 0 0 0 1 =1')).toBe(-4);
  expect(ask('cousin', '0 1 2 3 0\ndoe go:NaN 0 0 0 1')).toBe(-4);
  expect(ask('cousin', '0 1 2 3 0\ndoe go:go:2 0 0 0 1')).toBe(-4);
  const body = 'body wing cell=.1\nbone root - len=1 dir=0';
  expect(ask('aloft', ['2 1', body, 'missing 2', '', 'hide'].join('\x01'))).toBe(-4);
  expect(ask('aloft', ['2 1', body, '', '* 1 bad', 'hide'].join('\x01'))).toBe(-4);
  expect(ask('read', 'hoofed.body')).toBeGreaterThan(0);
});

test('cast links motion as a library and needs no terrain import', () => {
  const file = readFileSync('src/makers/life/fauna/cast/core.wasm');
  const module = new WebAssembly.Module(file);
  expect(WebAssembly.Module.imports(module)).toEqual([]);
  const names = WebAssembly.Module.exports(module).filter(e => e.kind === 'function').map(e => e.name);
  expect(names.sort()).toEqual(['aloft', 'at', 'breed', 'cousin', 'furred', 'grow', 'read', 'room', 'seats', 'stand', 'swims']);
});

test('made supplies the page with shapes, materials and camera data without drawing a film', () => {
  const scene = source('built/made/rust/src/base/trace.rs');
  expect(scene).toContain('struct Cam');
  expect(scene).not.toMatch(/struct Shot|fn (draw|path|calm)\(/);
  expect(source('built/made/rust/src/craft/table.rs')).not.toContain('fn flat(');
  expect(source('built/made/rust/src/craft/mix.rs')).not.toContain('fn sheets(');
  expect(source('built/made/rust/src/instruments/grow.rs')).not.toContain('fn outline(');
});

test('niches has no dependency on offline climate files and rejects missing or invalid land', () => {
  const c = maker('land/local-ground/niches');
  expect(source('land/local-ground/niches/src/lands.rs')).not.toMatch(/std::fs|std::env|Valley::load/);
  expect(c.head()).toBe(-2);
  const ptr = c.room(6);
  new Uint32Array(c.memory.buffer, ptr, 6).set([... 'valley'].map(v => v.charCodeAt(0)));
  expect(c.land()).toBe(-1);
  const bad = c.room(1);
  new Uint32Array(c.memory.buffer, bad, 1)[0] = 256;
  expect(c.land()).toBe(-4);
  expect(c.head()).toBe(-2);
});

test('niches encodes the land without the native cover summary or sample mix', () => {
  const folder = 'land/local-ground/niches/src/';
  const rust = readdirSync('src/makers/' + folder, { recursive: true }).filter(f => f.endsWith('.rs')).map(f => source(folder + f)).join('\n');
  expect(rust).toContain('pub fn told(l: &dyn Land');
  expect(rust).not.toContain('let clock = |_: &str| {}');
  expect(rust).not.toMatch(/pub fn (?:tell|total)\(f: &Field|pub fn told\(p: &Place/);
});

checked('land/local-ground/niches');
checked('land/local-ground/climate');

test('flora keeps the camera record without the offline film renderer', () => {
  expect(source('life/flora/fungi/src/trace.rs')).toContain('struct Cam');
  expect(source('life/flora/fungi/src/trace.rs')).not.toMatch(/struct Shot|fn draw/);
  for (const folder of ['fungi', 'small-green']) {
    expect(source('life/flora/' + folder + '/src/scenes.rs')).not.toMatch(/fn shot|std::fs::write/);
  }
});

function send(c, line, ArrayType = Uint8Array) {
  const chars = new TextEncoder().encode(line);
  const ptr = c.room(chars.length);
  new ArrayType(c.memory.buffer, ptr, chars.length).set(chars);
}

for (const folder of ['fungi', 'small-green']) {
  checked('life/flora/' + folder);
  test(folder + ' reports missing, malformed and unknown requests to the caller', () => {
    const c = maker('life/flora/' + folder);
    expect(c.parts()).toBe(-2);
    expect(c.about()).toBe(-2);
    send(c, 'unknown', Float32Array);
    expect(c.scene()).toBe(-1);
    send(c, 'unknown fine=NaN', Float32Array);
    expect(c.light()).toBe(-4);
    if (folder === 'fungi') {
      send(c, 'study kind=missing', Float32Array);
      expect(c.scene()).toBe(-1);
      send(c, 'study kind=fly-agaric fine=2', Float32Array);
      expect(c.scene()).toBe(0);
      expect(c.light()).toBe(0);
      expect(c.made(0, 4)).toBe(-3);
      expect(c.made(99999, 1)).toBe(-3);
      c.room(1);
      expect(c.ground(1)).toBe(-4);
      send(c, 'alien', Float32Array);
      expect(c.scene()).toBe(-4);
      expect(c.parts()).toBe(-2);
    } else {
      send(c, 'boulder ax=100000 ay=100000', Float32Array);
      expect(c.scene()).toBe(-5);
    }
  });
}

checked('life/fauna/rust');

test('small animals leave out the old light and mesh probes and the flower index', () => {
  expect(source('life/fauna/small/rust/src/surface/reflection.rs')).not.toMatch(/\bfn (?:fres|front)\(/);
  expect(source('life/fauna/small/rust/src/geo.rs')).not.toMatch(/\bfn bounds\(/);
  expect(source('life/fauna/small/rust/src/life.rs')).not.toMatch(/\bfn plants\(/);
  expect(source('life/fauna/small/rust/src/math.rs')).not.toMatch(/\bfn (?:fbm|pow)\(/);
});

checked('life/fauna/small/rust');

test('the swimming hull does not compute and discard paddle thrust', () => {
  expect(source('life/fauna/motion/rust/src/movement/swim.rs')).not.toContain('let _ = self.drive(');
});

checked('life/fauna/motion/rust');

checked('built/made/rust');

test('made reports incomplete and unknown records, invalid runs and malformed waves', () => {
  const c = maker('built/made/made');
  expect(c.shapes()).toBe(-2);
  for (const [text, status] of [
    ['base rover', -1], ['base pole rover=bad', -4], ['craft over face=bad', -4], ['base', -2], ['base unknown', -1], ['finds unknown', -1],
    ['craft row', -2], ['craft row ids=missing', -1], ['base row ids=missing', -1],
    ['craft launch id=moon-lander', -4], ['little orb id=missing', -1],
    ['instruments one', -2], ['green one face=missing', -1], ['green seven seeds=1,2', -4],
    ['little launch flight=base/index.json', -1], ['base station go=NaN', -4], ['finds fair-race bad', -4],
  ]) {
    send(c, text);
    expect(c.grown(), text).toBe(status);
  }
  send(c, 'finds fair-race seed=1');
  expect(c.grown()).toBe(0);
  expect(c.runs(0)).toBe(-4);
  expect(c.shapes()).toBe(0);
  expect(c.size()).toBeGreaterThan(0);
  expect(c.run(-1, 0, 0, 0)).toBe(-3);
  expect(c.size()).toBe(0);
  expect(c.run(0, 10, 2, 0)).toBe(-3);
  expect(c.skin(0, 0, -1, 0, 0, 0, 0, 0)).toBe(-3);
  new Uint8Array(c.memory.buffer, c.room(1), 1)[0] = 255;
  expect(c.grown()).toBe(-4);
  expect(c.about()).toBe(-2);
  for (const request of ['1 2', '8 20000 8 300 120 bad', '8 20000 8 300 120 1 2']) {
    send(c, request);
    expect(c.waves()).toBe(-4);
  }
  send(c, '8 20000 8 300 120 1');
  expect(c.waves()).toBe(0);
});

test('Made waves use the spectrum without image pages or native threads', () => {
  expect(source('built/made/rust/Cargo.toml')).toContain('sea = { path = "../../../land/sea/rust", default-features = false }');
  const sea = source('land/sea/rust/src/lib.rs');
  for (const declaration of ['pub mod core;', 'pub mod tiles;', '#[path = "waves/wind.rs"] pub mod wind;']) {
    expect(sea).toContain('#[cfg(feature = "surface")]\n' + declaration);
  }
  const spectrum = source('land/sea/rust/src/waves/spectrum.rs');
  expect(spectrum).toContain('use almagest_math::smooth;');
  const tools = readFileSync('src/core/math.rs', 'utf8') + spectrum + source('built/made/rust/src/sea/mod.rs');
  expect(tools).toContain('fn smooth(');
  expect(tools).not.toMatch(/fn threads|struct Page|std::thread/);
  expect(source('built/made/rust/src/green/figure.rs')).not.toContain('pub fn cost(');
});

test('Made traverses its geometry once without dummy jobs or unconditional light branches', () => {
  expect(source('built/made/rust/src/lib.rs')).not.toContain('mod par;');
  for (const file of ['craft/engines/smoke', 'instruments/observatories/giant', 'instruments/flight/sky']) {
    expect(source('built/made/rust/src/' + file + '.rs')).not.toMatch(/par::scope|\|\| true\b/);
  }
});

test('flora closes each mesh with exclusive access on every target', () => {
  const mesh = source('life/flora/fungi/src/mesh.rs');
  expect(mesh).toContain('for m in &mut self.mesh');
  expect(mesh).not.toMatch(/std::thread|unsafe impl Sync/);
});
