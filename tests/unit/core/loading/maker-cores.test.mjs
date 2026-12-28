import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';
import { failurePlaces } from '../../../../tools/checks/code/failures.mjs';
import { slopPlaces } from '../../../../tools/checks/slop/index.mjs';

const source = path => readFileSync('src/makers/' + path, 'utf8');
function maker(path) {
  const file = readFileSync('src/makers/' + path + '.wasm');
  return new WebAssembly.Instance(new WebAssembly.Module(file), { env: { land: () => 0 } }).exports;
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
  const dir = 'fauna/cast/core/';
  expect(source(dir + 'body/src/lib.rs')).not.toContain('mod out;');
  expect(source(dir + 'body/src/body.rs')).not.toMatch(/BODY_KEEP|BODY_NEAR|std::fs/);
  for (const sub of ['animals', 'cousins/legs']) {
    expect(source(dir + sub + '/src/out.rs')).not.toContain('fn write(');
    expect(source(dir + sub + '/src/cast.rs')).not.toContain('fn read(');
    expect(source(dir + sub + '/src/skin.rs')).not.toContain('std::thread');
  }
  for (const file of ['feathers/src/plume', 'creature-generator/src/place', 'reptiles/src/geo']) {
    expect(source(dir + file + '.rs')).not.toContain('std::thread');
  }
});

test('cast leaves out the offline reports, option tracking and unused shading calculations', () => {
  expect(source('fauna/cast/core/feathers/src/plume.rs')).not.toMatch(/\bfn (?:strips|bytes|barb_of)\(/);
  expect(source('fauna/cast/core/body/src/body.rs')).not.toMatch(/\bfn weigh\(/);
  expect(source('fauna/cast/core/reptiles/src/geo.rs')).not.toMatch(/\bfn (?:box3|knots)\(/);
  expect(source('fauna/cast/core/reptiles/src/shade.rs')).not.toMatch(/\bfn (?:is_near|ggx|vis)\(/);
  expect(source('fauna/cast/core/creature-generator/src/world.rs')).not.toMatch(/\bfn (?:unfit|line)\(/);
  expect(source('fauna/cast/core/creature-generator/src/kin.rs')).not.toMatch(/\bfn top_speed\(/);
  expect(source('fauna/cast/core/creature-generator/src/form.rs')).not.toMatch(/\bfn smooth01\(/);
  expect(source('fauna/cast/core/cousins/src/nums.rs')).not.toMatch(/\bfn unread\(|self\.asked/);
});

checked('fauna/cast/core');

test('cast rejects bad options and missing records before growth, and can still serve a record', () => {
  const c = maker('fauna/cast/core');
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
  const file = readFileSync('src/makers/fauna/cast/core.wasm');
  const module = new WebAssembly.Module(file);
  expect(WebAssembly.Module.imports(module)).toEqual([]);
  const names = WebAssembly.Module.exports(module).filter(e => e.kind === 'function').map(e => e.name);
  expect(names.sort()).toEqual(['aloft', 'at', 'breed', 'cousin', 'furred', 'grow', 'read', 'room', 'seats', 'stand', 'swims']);
});

test('made supplies the page with shapes, materials and camera data without drawing a film', () => {
  const scene = source('made/core/src/base/trace.rs');
  expect(scene).toContain('struct Cam');
  expect(scene).not.toMatch(/struct Shot|fn (draw|path|calm)\(/);
  expect(source('made/core/src/craft/table.rs')).not.toContain('fn flat(');
  expect(source('made/core/src/craft/mix.rs')).not.toContain('fn sheets(');
  expect(source('made/core/src/instruments/grow.rs')).not.toContain('fn outline(');
});

test('niches has no dependency on offline climate files and rejects missing or invalid land', () => {
  const c = maker('ground/niches');
  expect(source('ground/niches/src/lands.rs')).not.toMatch(/std::fs|std::env|Valley::load/);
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
  const folder = 'ground/niches/src/';
  const rust = readdirSync('src/makers/' + folder).filter(f => f.endsWith('.rs')).map(f => source(folder + f)).join('\n');
  expect(rust).toContain('pub fn told(l: &dyn Land');
  expect(rust).not.toContain('let clock = |_: &str| {}');
  expect(rust).not.toMatch(/pub fn (?:tell|total)\(f: &Field|pub fn told\(p: &Place/);
});

checked('ground/niches');
checked('ground/climate');

test('flora keeps the camera record without the offline film renderer', () => {
  expect(source('flora/fungi/src/trace.rs')).toContain('struct Cam');
  expect(source('flora/fungi/src/trace.rs')).not.toMatch(/struct Shot|fn draw/);
  for (const folder of ['fungi', 'small-green']) {
    expect(source('flora/' + folder + '/src/scenes.rs')).not.toMatch(/fn shot|std::fs::write/);
  }
});

function send(c, line, ArrayType = Uint8Array) {
  const chars = new TextEncoder().encode(line);
  const ptr = c.room(chars.length);
  new ArrayType(c.memory.buffer, ptr, chars.length).set(chars);
}

for (const folder of ['fungi', 'small-green']) {
  checked('flora/' + folder);
  test(folder + ' reports missing, malformed and unknown requests to the caller', () => {
    const c = maker('flora/' + folder);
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

checked('fauna/core');

test('small animals leave out the old light and mesh probes and the flower index', () => {
  expect(source('fauna/small/core/src/reflection.rs')).not.toMatch(/\bfn (?:fres|front)\(/);
  expect(source('fauna/small/core/src/geo.rs')).not.toMatch(/\bfn bounds\(/);
  expect(source('fauna/small/core/src/life.rs')).not.toMatch(/\bfn plants\(/);
  expect(source('fauna/small/core/src/m.rs')).not.toMatch(/\bfn (?:fbm|pow)\(/);
});

checked('fauna/small/core');

test('the swimming hull does not compute and discard paddle thrust', () => {
  expect(source('fauna/motion/core/src/swim.rs')).not.toContain('let _ = self.drive(');
});

checked('fauna/motion/core');

checked('made/core');

test('made reports incomplete and unknown records, invalid runs and malformed waves', () => {
  const c = maker('made/made');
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
  const tools = source('made/core/src/sea/core.rs');
  expect(tools).toContain('fn smooth(');
  expect(tools).not.toMatch(/fn threads|struct Page|std::thread/);
  expect(source('made/core/src/green/figure.rs')).not.toContain('pub fn cost(');
});

test('Made traverses its geometry once without dummy jobs or unconditional light branches', () => {
  expect(source('made/core/src/lib.rs')).not.toContain('mod par;');
  for (const file of ['craft/smoke', 'instruments/giant', 'instruments/sky']) {
    expect(source('made/core/src/' + file + '.rs')).not.toMatch(/par::scope|\|\| true\b/);
  }
});

test('flora closes each mesh with exclusive access on every target', () => {
  const mesh = source('flora/fungi/src/mesh.rs');
  expect(mesh).toContain('for m in &mut self.mesh');
  expect(mesh).not.toMatch(/std::thread|unsafe impl Sync/);
});
