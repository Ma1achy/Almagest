// node tools/cli/inspect/matter-light.mjs TREE [OTHER]: the light that each kind of matter and ground sends back by the shader of a tree, near, far and by family, over four widths of a pixel. With two trees it prints only what differs and ends with 1 if anything does. No graphics chip is used.
import { createServer } from 'vite';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PIXELS_M = [.0002, .003, .05, 2], PLACES = 6, DIGITS = 7;
const SOILS = ['dust', 'stained soil', 'dark sand', 'leaves', 'crowns', 'highland', 'lunar plain', 'gravel', 'old ice', 'sandstone', 'basalt', 'snow'];
const WORLDS = [{ seed: 1, gravity: 9.81, ageGyr: 2, air: true, rainMm: 800 }, { seed: 1, gravity: 1.6, ageGyr: 3, air: false, rainMm: 0 }];

async function lightOf(tree) {
  const server = await createServer({ root: resolve(tree), configFile: false, envFile: false, logLevel: 'error', cacheDir: join(tmpdir(), 'matter-light-' + process.pid + '-' + Date.now()),
    server: { middlewareMode: true, hmr: false, ws: false, watch: null }, optimizeDeps: { noDiscovery: true } });
  try {
    const load = path => server.ssrLoadModule(path), { runNative } = await load('/tests/unit/helpers/native/index.ts'), { MatterTable } = await load('/src/engine/render/matter/table.ts');
    const { matterCode } = await load('/src/engine/render/matter/compose.ts'), { KINDS } = await load('/src/engine/simulate/matter/kinds.ts'), { FAMILIES } = await load('/src/engine/simulate/matter/families/index.ts');
    const { groundRows } = await load('/src/engine/render/matter/surface/ground-rows.ts'), { visibleBands } = await load('/src/engine/render/matter/surface/answers.ts');
    const rows = Object.entries(KINDS).map(([name, make]) => ({ name, row: make(), ground: false }));
    for (const world of WORLDS) for (let i = 0; i < SOILS.length; i += 8) {
      const names = [...SOILS.slice(i, i + 8), 'pebbles', 'slabs'];
      groundRows(SOILS.slice(i, i + 8), world).forEach((row, k) => { if (row) rows.push({ name: names[k] + (world.air ? '' : ', no air'), row, ground: true }); });
    }
    const table = new MatterTable(), at = rows.map(({ row }) => table.add(row)), each = PIXELS_M.length * PLACES, lines = new Map();
    const shader = (far, only) => matterCode(undefined, only && new Set([only, 'columnar']), far ? { detail: 'far', extras: false, mixed: false, read: false }
      : only ? { detail: 'near', extras: false, mixed: false, read: false, unresolved: true, layered: true } : { unresolved: true }) + `
@group(0) @binding(0) var<storage, read> matter_table: array<vec4u>;
@group(0) @binding(1) var<storage, read> which: array<u32>;
@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let fp = array<f32, ${PIXELS_M.length}>(${PIXELS_M.join()})[(id.x / ${PLACES}u) % ${PIXELS_M.length}u];
  let k = f32(id.x % ${PLACES}u);
  let r = unpack_material(which[id.x / ${each}u]);
  let n = vec3f(0.0, 0.0, 1.0);
  let p = vec3f(0.31 * k + 0.05, 0.17 * k + 0.02, 0.0);
  let c = Cause(0.0, 0.5, 1.0, 0.4);
  surfaceWeather = vec2f(0.0);
  let m = mat_aged(r, ${far ? 'mat_unresolved(r, p, n, fp)' : 'mat_young(r, p, n, fp, c)'}, p, fp, c);
  let s = matter_skin(surfaceMaterial(r, p, n, fp, m));
  out[id.x] = vec4f(matter_sun(s, normalize(vec3f(-0.6, 0.2, 0.7)), 0.005, normalize(vec3f(0.3, 0.1, 0.9))), s.sent.y);
}`;
    for (const [form, far, only] of [['near', false], ['far', true], ...FAMILIES.map(({ id }) => [id, false, id])]) {
      const light = runNative(shader(far, only), [table.words(visibleBands, 'surface'), Uint32Array.from(at), new Float32Array(4 * rows.length * each)], rows.length * each);
      rows.forEach(({ name, row, ground }, i) => {
        // source: ground-rows.ts groundRows, only the beds of the ground have the layers that a shader of grains alone asks for
        if (only && (FAMILIES[row.family].id !== only || only === 'grains' && !ground)) return;
        const sum = (width, part) => { let all = 0; for (let k = 0; k < PLACES; k++) all += light[4 * ((i * PIXELS_M.length + width) * PLACES + k) + part]; return all / PLACES; };
        lines.set(form + ' ' + name, PIXELS_M.map((_, width) => [0, 1, 2, 3].map(part => sum(width, part).toPrecision(DIGITS)).join(' ')).join(' | '));
      });
    }
    return lines;
  } finally { await server.close(); }
}

const [tree, other] = process.argv.slice(2);
if (!tree) { console.error('Name a tree, or two to compare'); process.exit(2); }
const light = await lightOf(tree);
if (!other) { for (const [name, line] of light) console.log(name.padEnd(28), line); process.exit(0); }
const second = await lightOf(other), names = new Set([...light.keys(), ...second.keys()]);
let differ = 0;
for (const name of names) if (light.get(name) !== second.get(name)) { differ++; console.log(`${name}\n  ${light.get(name) ?? 'not there'}\n  ${second.get(name) ?? 'not there'}`); }
console.log(`${differ} of ${names.size} lines differ.`);
process.exit(differ ? 1 : 0);
