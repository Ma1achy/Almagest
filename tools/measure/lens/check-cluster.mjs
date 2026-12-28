// The cluster and the ring galaxy on the software adapter against pixels of the old program (cluster-pixels.json): node tools/measure/lens/check-cluster.mjs
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { runWgsl, wgsl } from './run-wgsl.mjs';
const root = new URL('../../..', import.meta.url).pathname, server = await createServer({ root, configFile: false, envFile: false, logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
const { clusterRows } = await server.ssrLoadModule('/tools/measure/lens/check-cluster.ts'); await server.close();
const px = JSON.parse(readFileSync(root + 'tests/unit/engine/render/light/lens/path/cluster-pixels.json', 'utf8')), W = 60, H = 50;
const code = `@group(0) @binding(0) var<storage, read> cluster_mass: array<ClusterMass>;\n@group(0) @binding(1) var<storage, read> cluster_term: array<vec2f>;\n@group(0) @binding(2) var<storage, read> cluster_light: array<ClusterLight>;\n@group(0) @binding(3) var<uniform> cluster: ClusterHead;\n@group(0) @binding(4) var<uniform> size: vec4f;\n@group(0) @binding(5) var<storage, read_write> out: array<vec4f>;
// the old program's three bands
fn glow(T: f32, g: f32) -> vec3f { let x = 14387.77 / vec3f(0.630, 0.532, 0.465); return (exp(x / 5800.0) - 1.0) / (exp(x / (T * g)) - 1.0); }
${wgsl(root + 'src/engine/render/light/lens/cluster.wgsl')}
@compute @workgroup_size(8) fn main(@builtin(global_invocation_id) i: vec3u) { if (i.x >= ${W * H}u) { return; } let at = vec2f(f32(i.x % ${W}u) + 0.5 - ${W / 2}.0, ${H / 2}.0 - f32(i.x / ${W}u) - 0.5) * size.x; out[i.x] = vec4f(cluster_seen(at), 0.0); }`;
const ids = ['cluster', 'dark', 'ring'], jobs = ids.map(id => { const r = clusterRows(id); return { code, entry: 'main', groups: [W * H / 8, 1, 1], out: { binding: 5, bytes: 16 * W * H }, buffers: [{ binding: 0, data: r.mass }, { binding: 1, data: r.term }, { binding: 2, data: r.light }, { binding: 3, uniform: true, data: r.head }, { binding: 4, uniform: true, data: Float32Array.of((id === 'ring' ? 7.5 : 110) / W, 0, 0, 0) }] }; });
let bad = 0;
(await runWgsl(jobs)).forEach((b, k) => {
  const v = new Float32Array(b), t = px[ids[k]]; let sum = 0, off = 0, far = 0;
  for (let i = 0; i < W * H; i++) { const a = v[4 * i + 1], c = t[3 * i + 1]; sum += c; off += Math.abs(a - c); if (Math.abs(a - c) > .02 * (c + .02)) far++; }
  console.log(`${ids[k]}: mean light ${(sum / W / H).toFixed(4)}, mean difference ${(100 * off / sum).toFixed(3)} %, pixels over 2 % off ${far} of ${W * H}`); if (off / sum > .01) bad++;
});
console.log(bad ? `${bad} out of tolerance` : 'All within 1 % of the light'); process.exit(bad ? 1 : 0);
