import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('each crust row gives a complete position and moment for one dipole', () => {
  const folder = 'src/kinds/cosmos/aurora/rust/src/';
  const rows = readFileSync(folder + 'crust.txt', 'utf8').trimEnd().split('\n');
  for (const row of rows) {
    const values = row.trim().split(/\s+/).map(Number);
    expect(values).toHaveLength(6);
    expect(values.every(Number.isFinite)).toBe(true);
  }
  expect(readFileSync(folder + 'globe.rs', 'utf8')).toContain('include_str!("crust.txt").lines()');
});

function maker(path) {
  return new WebAssembly.Instance(new WebAssembly.Module(readFileSync(path))).exports;
}

test('geology rejects unknown designs, incomplete records and queries without a crust or surface', () => {
  const c = maker('src/makers/land/terrain-processes/geology/geology.wasm');
  expect(c.open(6, 32)).toBe(-1);
  expect(c.open(0, 0)).toBe(-4);
  expect(c.crust_part(0)).toBe(-2);
  expect(c.heights(1, 1)).toBe(-2);
  expect(c.sheet(1, 1, 1)).toBe(-2);
  expect(c.site(0, 0, 0, 0, 0)).toBe(-2);
  c.room(13);
  expect(c.crust(16, 32, 0)).toBe(-4);
  expect(c.open(0, 32)).toBe(0);
  c.room(2);
  expect(c.site(0, 0, 0, 0, 0)).toBe(-4);
  expect(c.sheet(1, 1, 1)).toBe(-4);
  expect(c.heights(1, 1)).toBe(-4);
  new Float64Array(c.memory.buffer, c.room(3), 3).fill(0);
  expect(c.heights(1, 1)).toBe(-4);
  new Float64Array(c.memory.buffer, c.room(3), 3).set([0, 0, -1]);
  expect(c.heights(1, 1)).toBe(0);
  expect(c.size()).toBe(1);
});

test('weather requires a climate and complete page records before sampling', () => {
  const c = maker('src/kinds/land/weather/weather.wasm');
  expect(c.run(1)).toBe(-2);
  expect(c.spin(1)).toBe(-2);
  expect(c.fine()).toBe(-2);
  expect(c.fill()).toBe(-2);
  expect(c.storms()).toBe(-2);
  expect(c.packed(0, 0, 1)).toBe(-2);
  c.room(3);
  expect(c.begin(0, 32, 1, 1)).toBe(-4);
  expect(c.wake(0, 32, 1)).toBe(-4);
  expect(c.sky(0, 32, 64, 1)).toBe(-4);
  expect(c.begin(3, 32, 1, 1)).toBe(-1);
});

test('weather light tables reject truncated or inconsistent bands before installing them', () => {
  const c = maker('src/kinds/land/weather/weather.wasm');
  const send = (kind, data) => {
    const ptr = c.room(data.length / 4);
    new Uint8Array(c.memory.buffer, ptr, data.length).set(data);
    return c.light_table(kind);
  };
  const air = readFileSync('tests/fixtures/weather/whole-earth-air.bin');
  const drops = readFileSync('tests/fixtures/weather/whole-drops.bin');
  const light = readFileSync('tests/fixtures/weather/whole-earth-light.bin');
  expect(c.light_check(0, 16, 40, 100, 48)).toBe(-2);
  expect(send(4, light)).toBe(-2);
  expect(send(0, air.subarray(0, 20))).toBe(-4);
  expect(send(0, air.subarray(0, -4))).toBe(-4);
  expect(send(0, air)).toBe(0);
  expect(send(1, drops.subarray(0, -4))).toBe(-4);
  expect(send(1, drops)).toBe(0);
  expect(send(4, light.subarray(0, -4))).toBe(-4);
  expect(send(4, light)).toBe(0);
  expect(send(5, drops)).toBe(-3);
  air.writeUInt32LE(0xffffffff, 4);
  expect(send(0, air)).toBe(-4);
});

function cast() {
  const c = maker('src/makers/life/fauna/cast/core.wasm');
  const ask = (op, text, heights = []) => {
    const bytes = new TextEncoder().encode(text);
    const ptr = c.room(bytes.length + heights.length * 4);
    new Uint8Array(c.memory.buffer, ptr, bytes.length).set(bytes);
    new Uint8Array(c.memory.buffer, ptr + bytes.length, heights.length * 4).set(new Uint8Array(Float32Array.from(heights).buffer));
    return c[op](bytes.length, heights.length);
  };
  return { c, ask };
}

test('cast distinguishes absent designs from invalid text, counts, land grids and indices', () => {
  const { c, ask } = cast();
  expect(c.seats(0, 1, 7, 0, 1)).toBe(-2);
  const ptr = c.room(1);
  new Uint8Array(c.memory.buffer)[ptr] = 255;
  for (const op of ['grow', 'furred', 'swims', 'breed', 'stand', 'aloft', 'cousin', 'read']) {
    expect(c[op](1, 0), op).toBe(-4);
    expect(c[op](2, 0), op).toBe(-4);
  }
  expect(ask('read', 'unknown.body')).toBe(0);
  expect(ask('grow', 'animal=a\nanimal b')).toBe(-1);
  expect(ask('grow', 'animal=nest:x\nnest a')).toBe(-3);
  expect(ask('grow', 'animal=a\nanimal a', [0, 0, 1, 2, 0])).toBe(-4);
  expect(ask('furred', 'animal=a')).toBe(-4);
  expect(ask('aloft', 'bad')).toBe(-4);
  expect(ask('stand', 'world=no-such-design')).toBe(-1);
  expect(ask('breed', 'world=lyre group=worlds n=6')).toBe(-3);
  expect(ask('cousin', '0 1 2 3 0\ndoe bad 0 0 0 1')).toBe(-4);
  const n = ask('read', 'hoofed.body');
  expect(n).toBeGreaterThan(1);
  expect(ask('read', 'hoofed.body')).toBe(n);
});

test('cast still supplies the two soil meshes through the same compiled body catalogue', () => {
  const { c, ask } = cast();
  const words = ask('stand', 'world=lyre seed=1 fine=8 part=soil many=0 far=0.35 half=21 place=1');
  const buffer = new Uint8Array(c.memory.buffer, c.at(), words * 4);
  // source: the original cast WASM for this soil request
  expect(createHash('sha256').update(buffer).digest('hex')).toBe('c30e0c8d21f8663ba3baedd6e67241db4ad46b7bd99ff4be4b218c4b96c1da27');
});

test('the young disc refuses unprepared grids, short records and missing heat', () => {
  const c = maker('src/kinds/cosmos/planet-forming-disc/planet-disc.wasm');
  expect(c.scene_row(0, 1, 1, 1, 1, 1)).toBe(-2);
  expect(c.scene_map(0)).toBe(-2);
  expect(c.field_at()).toBe(-2);
  expect(c.field_row(4, 4, 4, 2, 0)).toBe(-2);
  expect(c.field_columns(4, 4, 1, 1, 0)).toBe(-2);
  expect(c.field_warm(1, 2)).toBe(-2);
  expect(c.field_warmed(1, 1)).toBe(-2);
  expect(c.scene()).toBe(-4);
  expect(c.coarse()).toBe(-4);
  expect(c.field()).toBe(-4);
  expect(c.field_heat(1)).toBe(-4);
  expect(c.field_soft(65536, 65536)).toBe(-4);
  expect(c.finish(1, 1)).toBe(-2);
  expect(c.field_light(1)).toBe(-2);
  c.room(6);
  expect(c.fly(1, 2)).toBe(-2);
  const p = c.room(8);
  new Float64Array(c.memory.buffer, p, 8).set([8, 8, 8, 0, 1, 1, 0.1, 0.5]);
  expect(c.coarse()).toBe(-4);
});

test('a disc can have radial flow and just one height sample', async () => {
  const { readFlow, sceneNumbers } = await import('../../../../src/kinds/cosmos/planet-forming-disc/core');
  const { birthOf } = await import('../../../../src/makers/cosmos/discs/planet-forming-disc');
  const birth = birthOf('giants');
  const bytes = readFileSync(`src/kinds/cosmos/planet-forming-disc/flow/${birth.flow}.flow`);
  const flow = readFlow(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  expect([flow.nt, flow.nq]).toEqual([1, 1]);
  const numbers = sceneNumbers(birth, { shape: [8, 8, 4], octaves: 2, by: [2, 2, 2] }, flow);
  const c = maker('src/kinds/cosmos/planet-forming-disc/planet-disc.wasm');
  const scene = record => {
    const p = c.room(record.length);
    new Float64Array(c.memory.buffer, p, record.length).set(record);
    return c.scene();
  };
  expect(scene(numbers.subarray(0, -1))).toBe(-4);
  expect(scene(numbers)).toBe(0);
  expect(c.scene_row(0, 8, 0, 2, 2, 2)).toBe(0);
});
