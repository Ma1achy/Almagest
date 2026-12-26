/**
 * Ink and chalk over a finished picture of the engine's, on the processor, with a count of the marks: number, size and where they lie.
 * node tools/drawn/run.mjs tools/drawn/over.ts PICTURE.png SCENARIO OUT.png [MODE] [plain] [incl az] [scans|grown] [light|first] [slip|on] [arms|whole|envelope|-] [trail|cosmic|ghost|-] [deep field 0-1] [first]
 * The last `first`: opened as a drawing: the first engine's own page of the scene, at its framing.
 * `plain`: the light of the picture as it is, without the key the paints work from. `light`: the picture is the keyed light itself.
 */
import { drawnScene } from '../../src/photometric/drawn/anchors';
import { drawPoints, keyedLight, penOf, type Drawings } from '../../src/photometric/drawn/draw';
import { FirstSky, type FirstSheets } from '../../src/photometric/drawn/first/scene';
import { firstDots } from '../../src/photometric/drawn/first/dots';
import { openedAs, pageAsk, pageFraming, settled } from '../../src/photometric/drawn/first/page';
import { pageCamera } from '../../src/photometric/drawn/first/page-camera';
import { PagePicture } from '../../src/photometric/drawn/first/page-picture';
import type { ObsState } from '../../src/photometric/types';
import { eyeOf } from '../../src/photometric/drawn/first/sky-marks';
import { Hand } from '../../src/photometric/drawn/grow';
import { setHand } from '../../src/photometric/drawn/hand';
import { InkPage } from '../../src/photometric/drawn/page';
import { keyed } from '../../src/photometric/drawn/paint';
import { MODES, compose, toothOf, type ModeId } from '../../src/photometric/drawn/paper';
import { DRAWN, drawnUniform } from '../../src/photometric/drawn/stage';
import { generateProceduralSplats } from '../../src/photometric/procedural';
import { cameraEye, defaultCamera, projectPoint3DToScreen } from '../../src/core/camera';
import { findScenario } from '../../src/photometric/presets';
import { ensureParamDefaults } from '../../src/session/defaults';
import { recalled } from '../../src/photometric/drawn/first/whole/kept';
import { existsSync, readFileSync } from 'node:fs';
import { readPng, sheet, writePng } from './files';

const [picture, scenario, out, mode = 'ink', key = 'keyed', incl, az, lines, laid, slip, sketched, crossed, field, framing] = process.argv.slice(2) as [string, string, string, ModeId?, string?, string?, string?, ('grown' | 'scans')?, ('light' | 'first')?, string?, ('arms' | 'whole' | 'envelope' | '-')?, ('trail' | 'cosmic' | 'ghost' | '-')?, string?, 'first'?], sketch = sketched === '-' ? undefined : sketched, crossing = crossed === '-' ? undefined : crossed;
const img = readPng(picture), W = img.w, H = img.h, s = findScenario(scenario), params = ensureParamDefaults(structuredClone(s.params)), cam = { ...defaultCamera(W, H), inclDeg: s.camera.inclDeg, azDeg: s.camera.azDeg, paDeg: s.camera.paDeg, zoom: s.camera.zoom, ...structuredClone(s.camera.pose), ...(incl && { inclDeg: +incl }), ...(az && { azDeg: +az }), width: W, height: H }, obs = { redshiftZ: 0, enableDeepField: true, ...s.obsPatch, drawn: { mode, lines, dots: laid, sketch, ...(slip === 'slip' && { slip: true }) } } as ObsState;
if (framing) { obs.drawn = openedAs(obs.drawn!, s.id); cam.zoom = 84 * 256 / 800 / cam.baseScale256; pageFraming(cam, obs, params); } const set = settled(obs.drawn!), ask = pageAsk(params, obs);
const at = 'public/drawn', hand = new Hand(JSON.parse(readFileSync(`${at}/hand.json`, 'utf8'))); setHand(hand);
const dots = sheet('dots', at), stars = sheet('stars', at), paper = readPng(`${at}/paper.png`), n = Math.min(dots.count, DRAWN.layers), m = Math.min(stars.count, DRAWN.stars);
const json = (n: string) => JSON.parse(readFileSync(`${at}/${n}.json`, 'utf8')), penlines = json('penlines') as FirstSheets['penlines'];
const D: Drawings = { dots: { ...dots, fill: (dots.meta.extent as number[]).map((e, i) => Math.min(1, e * 4 * (dots.meta.scale[i] ?? 1) / dots.meta.w)) }, stars, hand, first: { strokes: sheet('strokes', at) as unknown as NonNullable<Drawings['first']>['strokes'], pieces: sheet('pieces', at), knots: sheet('knots', at), cores: sheet('cores', at), sparks: sheet('sparks', at), penlines } };
const first: FirstSheets = { strokes: D.first!.strokes.meta, penlines, dots: firstDots(dots.meta as unknown as FirstSheets['dots']), cores: json('cores'), sketches: json('sketches') };
const scene = drawnScene(generateProceduralSplats(params), ask ? 500 : DRAWN.anchors, n, m, first), rgb = Float32Array.from({ length: 3 * W * H }, (_, i) => img.data[img.ch * Math.floor(i / 3) + i % 3]! / 255);
const ready = key === 'plain' ? undefined : key === 'light' ? { w: W, h: H, rgb: rgb.map(v => .036 + .964 * v) } : keyed({ w: W, h: H, rgb }), shown = ready ? keyedLight(ready) : Float32Array.from({ length: W * H }, (_, i) => .2126 * rgb[3 * i]! + .7152 * rgb[3 * i + 1]! + .0722 * rgb[3 * i + 2]!);
const page = new InkPage(W, H), tex = { w: paper.w, h: paper.h, rgb: Uint8Array.from({ length: 3 * paper.w * paper.h }, (_, i) => paper.data[paper.ch * Math.floor(i / 3) + i % 3]!) };
const home = Math.max(.5, Math.hypot(...cameraEye(cam))), fills = D.dots.fill, turned = pageCamera(drawnUniform(cam, { mode }, W, H, 0, 0, 512), W, H, home), began = performance.now(), whole = ask && new PagePicture(ask, first, fills, turned.cam, ask.P.merger && existsSync(`${at}/mergers.bin`) ? recalled(ask.P, json('mergers'), new Int16Array(Uint8Array.from(readFileSync(`${at}/mergers.bin`)).buffer)) : undefined), made = performance.now(), sky = whole ? whole.view(turned.cam, turned.spare, home, ask.P.mTime) : field ? new FirstSky(params, +field, first, fills).view(eyeOf(drawnUniform(cam, { mode }, W, H, 0, 0, 512), W, H, home)) : undefined;
const viewed = performance.now(), { placed } = drawPoints(page, (x, y, z) => projectPoint3DToScreen(cam, x, y, z), home, scene, shown, D, { mode: MODES[mode], pen: penOf(H), colour: MODES[mode].colour, own: laid === 'first' ? 1 : DRAWN.own, wobble: 1, lines, dots: set.dots, sketch: set.sketch, crossing, sky, alone: !!whole, ...(ready && { keyed: ready }) }, toothOf(paper.w, 3));
if (whole) console.log(`page: made in ${Math.round(made - began)} ms, this view ${Math.round(viewed - made)} ms, ${sky!.stamps.length} marks, ${sky!.pens.length} lines, ${sky!.quads!.length} pieces of strokes`);
writePng(out, W, H, compose(page, MODES[mode], tex, 1, undefined, set.slip));

const sizes = placed.map(p => p.size).sort((a, b) => a - b), q = (f: number) => +(sizes[Math.floor(f * (sizes.length - 1))] ?? 0).toFixed(2), A = scene.anchors, rings = [0, 0, 0, 0, 0, 0, 0, 0], dark: number[] = [];
for (const p of placed) rings[Math.min(7, Math.floor(2 * Math.hypot(A.x[p.index]!, A.y[p.index]!)))]!++;
let solid = 0, squares = 0; for (let y = 0; y + 12 <= H; y += 12) for (let x = 0; x + 12 <= W; x += 12) { let s = 0; for (let v = 0; v < 12; v++) for (let u = 0; u < 12; u++) s += page.ink[4 * ((y + v) * W + x + u) + 3]! / 144; dark.push(s); squares++; if (s > .75) solid++; }
console.log(JSON.stringify({ mode, key, page: [W, H], anchors: A.n, marks: placed.length, size: { p10: q(.1), p50: q(.5), p90: q(.9), most: q(1) }, byHalfScaleLength: rings, cover: +(100 * dark.reduce((a, b) => a + b, 0) / squares).toFixed(2), solidSquares: solid }));
