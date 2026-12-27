import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import common from '../../../src/engine/camera/shaders/look-common.wgsl?raw';
import shader from '../../../src/engine/light/sky/look.wgsl?raw';
import old from '../../fixtures/old-film/clouds.json';
import { expect, it } from 'vitest';
import { LOOKS, OLD_FILMS, lookUniform } from '../../../src/engine/camera/graph/looks';
import { sceneLook } from '../../../src/engine/camera/observe/scene-exposure';
import { systemOf } from '../../../src/kinds/planet/living/scenes';
import { EYE_WAVELENGTHS_UM } from '../../../src/makers/galaxy/physics/cones';

const eye = { channels: EYE_WAVELENGTHS_UM.map((um): [number, number][] => [[um, 1]]), z: 0 }, screen = (x: number) => 255 * (x < .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055);

it('develops the old light into the old picture', () => {
  const take = (text: string, name: string) => { const i = text.indexOf(`fn ${name}(`); return text.slice(i, text.indexOf('\n}', i) + 2); }, struct = common.slice(common.indexOf('struct LookUniform'), common.indexOf('\n}', common.indexOf('struct LookUniform')) + 2);
  const code = `${struct}\n@group(0) @binding(0) var<uniform> look: LookUniform; @group(0) @binding(1) var<storage, read> light: array<f32>; @group(0) @binding(2) var<storage, read_write> out: array<f32>;
${take(shader, 'old_film')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let i = 3u * id.x; let y = old_film(vec3f(light[i], light[i + 1u], light[i + 2u]), look); out[i] = y.x; out[i + 1u] = y.y; out[i + 2u] = y.z; }`;
  for (const p of old.pictures) {
    const s = systemOf(p.scene)!, film = OLD_FILMS[s.film!], look = sceneLook(s, LOOKS.eye, 'eye', eye)!, n = p.light.length, out = new Float32Array(3 * n);
    // In the engine the unit makes a white card `card` at the picture's exposure; the old light is in cd/m2 and its card has 133,289 / pi of them.
    const unit = film.card * 2 ** s.exposed! / (133289 / Math.PI); new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [n, 1, 1], { 0: { 0: lookUniform(look, 400, 1), 1: new Float32Array(p.light.flat().map(x => x * unit)), 2: out } });
    const off = p.picture.flat().map((want, i) => screen(out[i]!) - want), rms = Math.sqrt(off.reduce((t, x) => t + x * x, 0) / off.length); if (process.env.SHOW) console.log('FILM', p.scene, 'rms', rms.toFixed(2), 'greatest', Math.max(...off.map(Math.abs)).toFixed(1));
    expect(rms, p.scene).toBeLessThan(1.2); expect(off.filter(x => Math.abs(x) > 2.5).length / off.length, p.scene).toBeLessThan(.02);
  }
});
