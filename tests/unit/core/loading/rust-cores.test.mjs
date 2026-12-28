import { readFileSync, readdirSync } from 'node:fs';
import { expect, test } from 'vitest';

test('the disc keeps the generator of the far table as its sole example', () => {
  expect(readdirSync('src/kinds/cosmos/black-hole/rust/examples').filter(file => file.endsWith('.rs'))).toEqual(['far.rs']);
});

test('the river maker supplies the surface and caustic net without tracing a picture', () => {
  const path = 'src/makers/land/local-ground/rivers/src/';
  const source = readdirSync(path).filter(file => file.endsWith('.rs')).map(file => readFileSync(path + file, 'utf8')).join('\n');
  expect(source).toContain('fn net(');
  expect(source).not.toMatch(/\bfn (shoot|picture|dump)\(|\bstruct (River|World|Moving)\b/);
});

test('a bad land file does not occupy the river slot or poison the next read', () => {
  const folder = 'src/makers/land/local-ground/';
  const c = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(folder + 'rivers.wasm'))).exports;
  const data = readFileSync(folder + 'rivers/planet.bin');
  const load = bytes => {
    const p = c.room(Math.ceil(bytes.length / 4));
    new Uint8Array(c.memory.buffer, p, bytes.length).set(bytes);
    return c.land(bytes.length);
  };
  expect(load(data.subarray(0, 3))).toBe(-1);
  expect(load(Uint8Array.of(1, 0, 0, 0, 255, 255, 255, 255, 0, 0, 128, 63, 0, 0, 128, 63))).toBe(-2);
  expect(load(data.subarray(0, -1))).toBe(-1);
  expect(load(data)).toBe(0);
  expect(load(data)).toBe(-3);
});

test('ground keeps stone contact and no longer loads still-picture files', () => {
  const path = 'src/makers/land/local-ground/rust/src/';
  const source = readdirSync(path).filter(file => file.endsWith('.rs')).map(file => readFileSync(path + file, 'utf8')).join('\n');
  expect(source).toContain('fn over(');
  expect(source).not.toMatch(/fn picture\(|wood\.scene|Scene::read\(/);
});

test('the ground door names only places that the maker can build', () => {
  const root = 'src/makers/land/local-ground/';
  const source = readFileSync(root + 'rust/src/door.rs', 'utf8');
  const names = [...source.matchAll(/pub const (?:PLACES|OTHERS): .*? = (\[.*?\]);/g)].flatMap(m => JSON.parse(m[1]));
  expect(names).toContain('moon');
  const c = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(root + 'ground.wasm'))).exports;
  for (let i = 0; i < names.length + 2; i++) {
    c.about(i);
    expect(c.size()).toBeGreaterThan(0);
  }
});

test('the wood can serve moss twice with another request between', () => {
  const file = readFileSync('src/makers/land/local-ground/valley.wasm');
  const c = new WebAssembly.Instance(new WebAssembly.Module(file)).exports;
  function moss() {
    c.made(8, 0, 1);
    return new Uint32Array(c.memory.buffer, c.at(), c.size()).slice();
  }
  const first = moss();
  c.made(1, 0, 1);
  expect(first.length).toBeGreaterThan(5);
  expect(Buffer.from(moss().buffer).equals(Buffer.from(first.buffer))).toBe(true);
  expect(readFileSync('src/makers/land/local-ground/valley/src/wood.rs', 'utf8')).not.toContain('.unwrap()');
});

test('flesh walks blocks in key order without spawning native workers', () => {
  const path = 'src/makers/life/fauna/flesh/';
  const c = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(path + 'core.wasm'))).exports;
  const end = z => [0, 0, z, 1, 0, 0, 0, 1, 0, .15, .15, 2, 0, 1, z];
  const v = [.048, 0, 0, 1, .01, 1, 0, .01, 0, 2, ...end(0), ...end(1)];
  const p = c.room(v.length);
  new Float32Array(c.memory.buffer, p, v.length).set(v);
  const count = c.skin();
  const [points, faces] = new Uint32Array(c.memory.buffer, c.at(), 2);
  expect(faces).toBeGreaterThan(0);
  expect(count).toBe(2 + 32 * points + 3 * faces);
  expect(readFileSync(path + 'rust/src/lib.rs', 'utf8')).not.toContain('std::thread');
});

test('crags retain rock queries and tree shapes without the picture renderer', () => {
  const path = 'src/makers/land/terrain-processes/crags/rust/src/';
  const files = readdirSync(path);
  expect(files).toContain('plant.rs');
  expect(files).not.toContain('draw.rs');
  expect(readFileSync(path + 'door.rs', 'utf8')).toContain('fn ray(');
  expect(readFileSync(path + 'net.rs', 'utf8')).not.toContain('struct Fan');
});

test('crag requests distinguish a missing layout and an unknown design', () => {
  const file = readFileSync('src/makers/land/terrain-processes/crags/crags.wasm');
  const c = new WebAssembly.Instance(new WebAssembly.Module(file)).exports;
  expect(c.mesh(0, 1)).toBe(-2);
  expect(c.make(7)).toBe(-1);
});

test('faults expose the cloud grid without a second renderer or downcast', () => {
  const path = 'src/makers/land/terrain-processes/faults/rust/src/';
  const scene = readFileSync(path + 'draw.rs', 'utf8');
  expect(scene).not.toMatch(/fn (render|develop)\(/);
  expect(scene).toContain('gas: Vec<Cloud>');
  const door = readFileSync(path + 'door.rs', 'utf8');
  expect(door).toContain('fn grid(');
  expect(door).not.toContain('as *const dyn');
});

test('an unknown fault site fails before allocating a globe', () => {
  const file = readFileSync('src/makers/land/terrain-processes/faults/faults.wasm');
  const c = new WebAssembly.Instance(new WebAssembly.Module(file)).exports;
  expect(c.make(30)).toBe(-1);
  expect(c.make(-1)).toBe(-1);
  expect(c.size()).toBe(0);
});

test('first light bakes the layer and leaves the march to the engine', () => {
  const source = readFileSync('src/kinds/cosmos/early-universe/rust/src/layer.rs', 'utf8');
  expect(source).toContain('fn bake(');
  expect(source).not.toContain('fn march(');
});

test('first light rejects missing rows, duplicate names and impossible sizes before accepting the solver tables', () => {
  const folder = 'src/kinds/cosmos/early-universe/';
  const c = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(folder + 'early.wasm'))).exports;
  const data = readFileSync(folder + 'tables.bin');
  function load(bytes) {
    const p = c.file(bytes.length);
    new Uint8Array(c.memory.buffer, p, bytes.length).set(bytes);
    return c.load();
  }
  expect(load(data.subarray(0, 1))).toBe(-1);
  expect(load(data.subarray(0, -1))).toBe(-1);
  expect(load(Buffer.alloc(4))).toBe(-2);
  const duplicate = Buffer.from(data);
  const next = 4 + 20 + data.readUInt32LE(20) * data.readUInt32LE(12);
  data.copy(duplicate, next, 4, 12);
  expect(load(duplicate)).toBe(-3);
  for (const [offset, value] of [[4, 255], [12, 6], [16, 0], [20, 0xffffffff]]) {
    const bad = Buffer.from(data);
    bad.writeUInt32LE(value, offset);
    expect(load(bad)).toBe(-2);
  }
  expect(load(data)).toBe(0);
  expect(c.depth(5)).toBeGreaterThan(0);
});

test('motion checks a walker record and rejects stale handles', () => {
  const file = readFileSync('src/makers/life/fauna/motion/core.wasm');
  const c = new WebAssembly.Instance(new WebAssembly.Module(file), { env: { land: () => 0 } }).exports;
  const leg = side => [side, 0, 0, side * .2, 0, 3, 0, 0, 0, .1, 0, -.3, 0, 0, -.6];
  const record = [24, .4, .2, .2, 0, .25, .12, .05, 0, .4, 0, 0, 2, 0, 0, 0, .4, 0, .1, .2, .18, -.4, 0, 0, 2, 0, 0, 0, -.3, 0, -.1, 2, .5, 4, 2, ...leg(-1), ...leg(1), 2, 0, .5];
  const ptr = c.io();
  new Float64Array(c.memory.buffer, ptr, record.length).set(record);
  const make = n => c.walker_new(1, 9.81, 0, 0, 0, n);
  expect(make(record.length - 1)).toBe(-4);
  const k = make(record.length);
  expect(k).toBeGreaterThanOrEqual(0);
  expect(c.walker_frame(k, 0)).toBeGreaterThan(0);
  expect(c.walker_free(k)).toBe(0);
  expect(c.walker_run(k, 0)).toBe(-3);
  expect(c.walker_frame(k, 0)).toBe(-3);
  expect(c.walker_free(k)).toBe(-3);
});

test('the deer body uses the same ordered traversal for native and wasm builds', () => {
  const source = readFileSync('src/makers/life/fauna/rust/src/body/mod.rs', 'utf8');
  expect(source).not.toContain('std::thread');
  expect(source).not.toContain('std::env');
});

test('deer use the exported mesh and clip without a separate skin poser', () => {
  const source = readFileSync('src/makers/life/fauna/rust/src/body/skin.rs', 'utf8');
  expect(source).toContain('fn bind(');
  expect(source).not.toContain('fn pose(');
});

test('both deer exports reject a kind without a bundled body', () => {
  const file = readFileSync('src/makers/life/fauna/core.wasm');
  const c = new WebAssembly.Instance(new WebAssembly.Module(file)).exports;
  expect(c.form(1)).toBe(-1);
  expect(c.clip(1)).toBe(-1);
});

test('small animals link the motion library without exporting walkers or importing terrain', () => {
  const file = readFileSync('src/makers/life/fauna/small/small.wasm');
  const module = new WebAssembly.Module(file);
  expect(WebAssembly.Module.imports(module)).toEqual([]);
  expect(WebAssembly.Module.exports(module).filter(e => e.kind === 'function').map(e => e.name).sort()).toEqual(['at', 'made', 'room']);
});

test('small animals distinguish unknown names from malformed options and input bytes', () => {
  const file = readFileSync('src/makers/life/fauna/small/small.wasm');
  const c = new WebAssembly.Instance(new WebAssembly.Module(file)).exports;
  function ask(data) {
    const b = Buffer.from(data);
    const p = c.room(b.length);
    new Uint8Array(c.memory.buffer, p, b.length).set(b);
    return c.made(b.length);
  }
  expect(ask([255])).toBe(-4);
  expect(ask('alone unknown')).toBe(-1);
  expect(ask('picture unknown')).toBe(-1);
  expect(ask('picture bee sun=15')).toBe(-4);
  expect(ask('alone ant seed=bad')).toBe(-4);
  expect(ask('alone ant seed=7')).toBeGreaterThan(0);
});
