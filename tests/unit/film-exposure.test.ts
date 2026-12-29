/** Every camera and film before six kinds of scene, on the shader's own functions: reading, exposure, density, scan. No light spreads, no grain. */
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { exposureText, source } from '../../src/photometric/film/pass';
import { filmDevice, presetDocuments, automaticSeconds, type FilmId } from '../../src/photometric/film/device';
import { filmParameters } from '../../src/photometric/film/parameters';

const mag = (m: number) => 108864 * 10 ** (-.4 * m);
/** [share of the picture, cd/m²], by surface brightness as published for such things. */
export const SCENES: Record<string, [number, number][]> = {
  'start view': [[.005, mag(16)], [.05, mag(20)], [.25, mag(21)], [.35, mag(22)], [.245, mag(23)], [.1, mag(24.5)]],
  'spiral outside': [[.01, mag(18.5)], [.04, mag(20.5)], [.15, mag(22)], [.2, mag(23.5)], [.25, mag(25.5)], [.35, mag(28.5)]],
  'planet by day': [[.25, 8000], [.2, 5000], [.1, 2000], [.05, 200], [.4, 1e-8]],
  'star close': [[.5, 1.9e9], [.2, 1.1e9], [.3, 1e-6]],
  'bright nebula': [[.05, mag(17)], [.2, mag(19)], [.4, mag(21)], [.35, mag(23)]],
  'black hole disc': [[.08, 1e11], [.2, 1e9], [.02, 1e6], [.7, 1e-7]],
};
const N = 6;
/** Named lines of the shader, as a program for the interpreter: patches of even light instead of a picture. */
function program() {
  const part = (from: string, to: string) => { const a = source.indexOf(from), b = source.indexOf(to, a + 1); if (a < 0 || b < 0) throw Error('The shader has changed: ' + from); return source.slice(a, b); };
  const scan = part('  let slide = cfg[14].x>0.0;', '  rgb += (u-0.5)/3294.6;').replace(/  let speck = [^\n]*\n/, '').replace('  let light = max(vec3f(1e-5),signal+z*', '  let light = max(vec3f(1e-5),signal+0.*')
    .replace(/  if \(cfg\[1006\]\.y>0\.\) \{[^}]*\} else if/, '  if').replaceAll('+speck', '').replace('*exp2(-3.3219*speck)', '');
  return new WgslParser().parse(`
    @group(0) @binding(0) var<storage,read> cfg: array<vec4f>;
    @group(0) @binding(1) var<storage,read> lights: array<vec4f>;
    @group(0) @binding(2) var<storage,read_write> result: array<vec4f>;
    var<private> exposure: vec4f;
    var<private> sh_counts: array<u32,128>;
    ${part('fn reading_at', '// A common layout')}
    ${part('fn meterAperture', '// The scene texture is mutable')}
    ${part('const METER_FROM', 'var<workgroup> group_bins')}
    ${part('fn meter_ev', '@compute @workgroup_size(256)\nfn meter_tiles')}
    ${part('fn filter_stops', '@compute @workgroup_size(256)\nfn meter(')}
    ${part('fn doseIndex', '// Grain coordinates')}
    ${part('fn transmission', 'fn transport')}
    ${part('fn printRatio', 'fn encodeRGB')}
    fn scanned(d: vec3f) -> vec3f { ${scan} return clamp(rgb,vec3f(0),vec3f(1)); }
    @compute @workgroup_size(1) fn main() {
      for (var k=0u; k<${N}u; k++) {
        let l = lights[k]; if (l.x<=0.) { continue; }
        let at = clamp(log2(l.y)-METER_FROM,-1.,62.999); let bin = u32(max(0.,1.+floor(at))); let w = u32(round(4096.*l.x));
        sh_counts[bin] += w; if (bin>0u) { sh_counts[64u+bin] += u32(round(255.*fract(at)*f32(w))); }
      }
      ${part('      let read = light_reading(false);', '      state.measured').replace('let read', 'let read')}
      let ev = log_+log2(100./cfg[4].w);
      let said = programmed(ev);
      exposure = vec4f(said.x,said.y,ev,said.z);
      result[0] = exposure;
      let t = exposure.y; let f = exposure.x;
      let u = clamp(2.*(log2(t)+10.),0.,58.); let i = min(57u,u32(u));
      let response = mix(cfg[471u+i],cfg[472u+i],u-f32(i));
      let stops = response.w+log2(0.78539816*cfg[1].w/(f*f))-filter_stops();
      for (var k=0u; k<${N}u; k++) {
        let x = doseIndex(vec3f(lights[k].y),response.rgb,stops);
        var d = vec3f(0);
        for (var c=0; c<3; c++) { let m = min(255,i32(x[c])); d[c] = mix(cfg[16+m][c],cfg[17+m][c],x[c]-f32(m)); }
        if (cfg[10].y>0.) { d = d.rrr; }
        result[1u+k] = vec4f(scanned(d),1.);
      }
    }`);
}
const code = program();
export function take(id: FilmId, scene: [number, number][], more: object = {}) {
  const { lens, cine } = filmDevice(id);
  const cfg = filmParameters({ id, cdPerUnit: 1, skyCd: 0, seconds: automaticSeconds(id), fNumber: lens.fRange![0]!, automatic: true, program: 'Auto', tracking: true, metering: cine ? 'spot' : 'centre', crop: 1, frame: 1, ...more }, 300, 200);
  const lights = new Float32Array(4 * N), result = new Float32Array(4 * (N + 1)); scene.forEach(([w, l], i) => lights.set([w, l], 4 * i));
  new WgslExec(code).dispatchWorkgroups('main', 1, { 0: [cfg, lights, result] });
  const encode = (x: number) => 255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055);
  const levels = scene.map((_, i) => [4, 5, 6].map(c => encode(result[4 * i + c]!))), light = levels.map(([r, g, b]) => .21 * r! + .72 * g! + .07 * b!);
  const lit = scene.map(([, l]) => l > scene.reduce((a, [w, x]) => a + w * x, 0) * 2 ** -8);
  return { f: result[0]!, t: result[1]!, status: result[3]!, light, levels, mean: scene.reduce((a, [w], i) => a + w * light[i]!, 0),
    /** Of what is there to be seen. */ seen: scene.reduce((a, [w], i) => a + (lit[i] ? w * light[i]! : 0), 0) / scene.reduce((a, [w], i) => a + (lit[i] ? w : 0), 0) };
}
const ids = presetDocuments.map(d => d.id as FilmId);

describe('automatic exposure', () => {
  it('never comes out nearly black or nearly white, whatever the camera, the film and the scene', () => {
    const rows: string[] = [], bad: string[] = [];
    for (const id of ids) {
      const cells: string[] = [];
      for (const [name, scene] of Object.entries(SCENES)) {
        const was = take(id, scene, { handHeld: true }), now = take(id, scene), longest = filmDevice(id).body.shutterS![1]!;
        cells.push(`${was.seen.toFixed(0)} → ${now.seen.toFixed(0)} (${exposureText(now.f, now.t, now.status, longest)})`);
        if (now.seen < 45 || now.seen > 215) bad.push(`${id}, ${name}: ${now.seen.toFixed(0)}, ${exposureText(now.f, now.t, now.status, longest)}`);
      }
      rows.push(`| ${id} | ${cells.join(' | ')} |`);
    }
    if (process.env.FILM_TABLE) writeFileSync(process.env.FILM_TABLE, `| film | ${Object.keys(SCENES).join(' | ')} |\n|---|${'---|'.repeat(6)}\n${rows.join('\n')}\n`);
    expect(bad).toEqual([]);
  }, 600000);
});
