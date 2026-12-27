// Parts of a picture that take the graphics card long: which are on the screen, how they are cut, and how they are left out.
import { afterEach, expect, it, vi } from 'vitest';
import { cameraFocalPx, cameraFrame, defaultCamera, type CameraState } from '../../src/core/camera';
import { filmCamera } from '../../src/engine/film/camera';
import { bodyFrame, withoutDiscs } from '../../src/engine/body/frame';
import { pixelsOf } from '../../src/engine/body/apparent';
import { BallRows, SourceRows } from '../../src/engine/body/ball-rows';
import type { BodyFrame } from '../../src/engine/body/body-frame';
import { fedHole, systemFrames, type BodyScene } from '../../src/engine/body/scene';
import { SYSTEMS } from '../../src/kinds/planet/living/scenes';
import { MILKY_WAY_KPC_PER_UNIT as K } from '../../src/makers/galaxy/milky-way';
import { flightFrames } from '../../src/universe/scene-frames';
import { place } from '../body/poses';
import { LivingPass } from '../../src/kinds/planet/living/pass';
import type { Part } from '../../src/engine/gpu/losses';
import { RendererOwner } from '../../src/engine/renderer-owner';
import type { RenderResources } from '../../src/engine/renderer';
import type { ObsState } from '../../src/makers/galaxy/types';
import { compile, graph, library } from '../../src/engine/camera/graph/observe';
import { useFilm } from '../../src/ui/film-parts';
import { fakeSession } from './interface/rig';
import { defaultSessionState } from '../../src/session/renderer-session';

afterEach(() => vi.unstubAllGlobals());

async function made() {
  const device = { limits: { maxTextureDimension2D: 8192, maxStorageBufferBindingSize: 1 << 27, maxBufferSize: 1 << 28 }, lost: new Promise(() => {}), addEventListener() {}, destroy() {}, pushErrorScope() {}, popErrorScope: async () => null };
  vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({ limits: device.limits, features: new Set(), info: {}, requestDevice: async () => device }) } }); vi.stubGlobal('document', { getElementById: () => null });
  const drawn: ObsState[] = [], from: CameraState[] = [];
  class Small { static createHierarchy() { return {}; } build() {} dispose() {} forget() {} prepareEdit(p: unknown) { return p; } render(...a: unknown[]) { drawn.push(a[2] as ObsState); from.push(a[1] as CameraState); return {}; } }
  const owner = new RendererOwner({} as HTMLCanvasElement, Small as never as typeof RenderResources); await owner.init();
  return { owner, drawn, from };
}

it('sends waves and clouds of a living planet apart, and nothing where there are none', () => {
  const run = (waves: boolean, showing: boolean, river = false) => { const did: string[] = [];
    LivingPass.prototype.encode.call({ waves: { encode: () => { if (waves) did.push('waves'); return waves; } }, stream: { encode: () => { if (river) did.push('river'); return river; } }, clouds: { encode: () => did.push('clouds') }, showing } as never, {} as never, () => did.push('|')); return did.join(' '); };
  expect(run(true, true)).toBe('waves | clouds |'); expect(run(false, true)).toBe('clouds |'); expect(run(true, false)).toBe('waves |'); expect(run(false, false)).toBe('');
  expect(run(false, true, true)).toBe('river | clouds |');
});

it('knows which spheres are in the picture', () => {
  const see = (at: number[], radiusKm = 6000) => pixelsOf({ order: [{ radiusM: radiusKm * 1e3 }], eyeKm: [at], width: 1600, height: 900, focal: 1000 } as never as BodyFrame, 0);
  expect(see([0, 0, -20000])).toBeCloseTo(1000 * Math.asin(.3), 6); expect(see([0, 0, 20000])).toBe(0); expect(see([60000, 0, -20000])).toBe(0);
  // A point of light is not what stopped the card; the ground under one's feet may be.
  expect(see([0, 0, -1e8])).toBe(0); expect(see([0, 6000.002, 0])).toBe(900);
});

it.each(['Ideal space camera', 'JWST NIRCam', 'SDSS', ...library.filter(d => 'look' in d && d.look).slice(0, 2).map(d => d.name)])('meters the light where film is left out, as the ideal camera does when it is chosen: after %s', async before => {
  const { owner, drawn } = await made(), choose = (s: ReturnType<typeof fakeSession>, name: string) => compile(graph(library.find(d => d.name === name)!)).install(s), s = fakeSession(), chosen = fakeSession();
  for (const x of [s, chosen]) { choose(x, before); useFilm(x, 'portra'); }
  // The film took the meter away. The plain camera must have it back, or a galaxy is black.
  expect(s.obs.exposureProgram).toBeUndefined(); choose(chosen, 'Ideal space camera'); expect(chosen.obs.exposureProgram).toBe('Auto');
  const plain = (o: ObsState) => Object.fromEntries(Object.entries(o).filter(([k, v]) => v !== undefined && !k.startsWith('film')));
  const draw = () => { owner.render(s.params, s.camera, s.obs); return drawn.at(-1)!; }, own = structuredClone(s.obs);
  expect(draw().filmDevice).toBe('portra');
  owner.gpu.leftOut.leave(['film'], owner.gpu.parts); expect(draw().filmDevice).toBeUndefined(); expect(plain(draw())).toEqual(plain(chosen.obs));
  // Known only from the page before: the same.
  owner.askFor('film'); owner.gpu.leftOut.leave(['film']); expect(plain(draw())).toEqual(plain(chosen.obs));
  // The person's own settings are as they were, and the film comes back with them.
  expect(s.obs).toEqual(own); owner.askFor('film'); expect(draw()).toEqual(own);
});

it.each(['orbit', 'fly'] as const)('frames the scene as the film did where it is left out: %s', async mode => {
  const { owner, from } = await made(), s = fakeSession(), size = (c: CameraState) => cameraFocalPx(c) / cameraFrame(c).axial / c.height;
  s.setCameraMode(mode); const before = size(s.camera); useFilm(s, 'portra'); const film = filmCamera(s.camera, 'portra', s.obs.filmCrop, s.obs.filmPresentation), own = structuredClone(s.camera);
  owner.render(s.params, s.camera, s.obs); owner.gpu.leftOut.leave(['film'], owner.gpu.parts); owner.render(s.params, s.camera, s.obs);
  expect(size(from.at(-1)!) / size(film)).toBeCloseTo(1, 3); expect(size(from.at(-1)!) / before).toBeCloseTo(1, 2); expect(s.camera).toEqual(own);
});

it('draws without the parts that are left out, until they are switched off or another is chosen', async () => {
  const { owner, drawn } = await made();
  const { params, camera, obs } = defaultSessionState(640, 480, 'spiral'), draw = (more: Partial<ObsState>) => { owner.render(params, camera, { ...obs, ...more }); return drawn.at(-1)!; }, films = { filmDevice: 'portra', darkMatter: true } as const;
  expect(draw(films)).toMatchObject(films);
  owner.gpu.leftOut.leave(['film', 'dark matter'] satisfies Part[], owner.gpu.parts);
  for (let i = 0; i < 3; i++) { const o = draw(films); expect([o.filmDevice, o.darkMatter]).toEqual([undefined, undefined]); }
  draw({ filmDevice: 'portra' }); expect(draw(films).darkMatter).toBe(true); expect(draw(films).filmDevice).toBeUndefined();
  owner.askFor('film'); expect(draw(films).filmDevice).toBe('portra');
});

it('meters the light where dark matter is left out, whatever the shutter was set to before', async () => {
  const { owner, drawn } = await made(), s = fakeSession(); compile(graph(library.find(d => d.name === 'Dark matter')!)).install(s);
  const draw = (more: Partial<ObsState> = {}) => { owner.render(s.params, s.camera, { ...s.obs, ...more }); return drawn.at(-1)!; };
  expect(draw()).toMatchObject({ darkMatter: true, darkMatterExposure: true }); owner.gpu.leftOut.leave(['dark matter'], owner.gpu.parts);
  // Alone or over the galaxy, automatic or with a time of one's own that dark matter's had hidden: the galaxy, metered.
  for (const more of [{}, { darkMatterMix: 1 }, { exposureProgram: 'M', exposureTimeSec: 1e-4, iso: 100, stackCount: 1 }, { exposureProgram: undefined }] as const) {
    const o = draw(more); expect(o.darkMatter).toBeUndefined(); expect(o.darkMatterExposure).toBeUndefined(); expect([o.exposureProgram, o.exposureTimeSec]).toEqual(['Auto', undefined]);
  }
  // A shutter that dark matter had left to the person is theirs still.
  expect(draw({ darkMatterExposure: undefined, exposureProgram: 'M', exposureTimeSec: 2 })).toMatchObject({ exposureProgram: 'M', exposureTimeSec: 2 });
  owner.askFor('dark matter'); expect(draw({ exposureProgram: 'M', exposureTimeSec: 1e-4 })).toMatchObject({ darkMatter: true, darkMatterExposure: true, exposureProgram: 'M', exposureTimeSec: 1e-4 });
});

it('leaves a shutter set by hand alone on a page that opens without the dark matter left out before', async () => {
  const { owner, drawn } = await made(), s = fakeSession(), draw = (more: Partial<ObsState>) => { owner.render(s.params, s.camera, { ...s.obs, darkMatterExposure: true, exposureProgram: 'M', exposureTimeSec: 2, ...more }); return drawn.at(-1)!; };
  // Known from the page before, and still out: it has not been in this scene yet.
  owner.gpu.leftOut.leave(['dark matter']); const o = draw({}); expect(owner.gpu.leftOut.parts).toEqual(['dark matter']); expect([o.exposureProgram, o.exposureTimeSec]).toEqual(['M', 2]);
  expect(draw({ darkMatter: true })).toMatchObject({ darkMatter: undefined, exposureProgram: 'Auto', exposureTimeSec: undefined });
});

it.each([['black hole', fedHole()], ...SYSTEMS.filter(x => x.make().spheres.some(s => s.planet)).map(x => ['living planet', x.make()] as const)] as [Part, BodyScene][])('what stands in place of a %s is lit as it should be, under the same meter', async (part, scene) => {
  const { owner, drawn } = await made(), s = fakeSession(); owner.gpu.bodies = scene; compile(graph(library.find(d => d.name === 'Ideal space camera')!)).install(s);
  owner.render(s.params, s.camera, s.obs); const before = drawn.at(-1)!; owner.gpu.leftOut.leave([part], owner.gpu.parts); owner.render(s.params, s.camera, s.obs);
  expect(owner.gpu.leftOut.parts).toEqual([part]); expect(drawn.at(-1)).toEqual(before); expect(before.exposureProgram).toBe('Auto');
  // The numbers from which the trace without the part draws it, from the lit side.
  const it_ = scene.spheres.find(x => x.hole ?? x.planet)!, sun = scene.spheres.find(x => x.albedo === undefined && x !== it_), to = sun ? sun.position.map((x, i) => x - it_.position[i]!) : [1, 0, .3], l = Math.hypot(...to), eye = it_.position.map((x, i) => x + 4 * it_.radiusM * to[i]! / l) as [number, number, number];
  const f = bodyFrame(scene, Object.assign(defaultCamera(800, 500), place(scene, K, eye, to.map(x => -x / l) as [number, number, number], [0, 0, 1], 45)), flightFrames(K, systemFrames(scene)), { channels: [[[.62, 1]], [[.55, 1]], [[.45, 1]]], z: 0 });
  const row = f.order.indexOf(it_), at = (x: number) => Array.from(f.balls.subarray(row * BallRows.rows * 4 + x, row * BallRows.rows * 4 + x + 3)); expect(pixelsOf(f, row)).toBeGreaterThan(50);
  // A hole without its disc is black (body-hole.test.ts), and what the disc lights keeps its light.
  if (it_.hole) { const flux = f.sources.slice(); withoutDiscs(f, -1, false); expect(at(BallRows.float('glow', 'r'))).toEqual([0, 0, 0]); expect(f.sources).toEqual(flux); expect(Math.max(...flux)).toBeGreaterThan(0); }
  else { for (const v of at(BallRows.float('albedo', 'r'))) expect(v).toBeGreaterThan(.02); for (let k = 0; k < 3; k++) expect(f.sources[SourceRows.float('flux', 'r') + k]).toBeGreaterThan(0); }
});
