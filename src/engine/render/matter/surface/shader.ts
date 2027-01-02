import { withoutBlocks } from '../../gpu/wgsl-modules';
import type { GroundStage } from '../../ground/stages';
import groundBase from '../../ground/base.wgsl?raw';
import geometry from '../../ground/geometry.wgsl?raw';
import identity from '../../ground/identity.wgsl?raw';
import laidFlat from '../../ground/flat.wgsl?raw';
import distant from '../../ground/distant.wgsl?raw';
import resolve from '../../ground/resolve.wgsl?raw';
import groundPixel from '../../ground/pixel.wgsl?raw';
import aroundSoils from '../../ground/around.wgsl?raw';
import groundSky from '../../ground/sky.wgsl?raw';
import painted from '../../ground/painted.wgsl?raw';
import { groundTrace, nodeCover, pageEntry, pageMoves, reliefCover } from '../../ground/shader';
import intersection from '../../ground/intersection.wgsl?raw';
import vertex from './vertex.wgsl?raw';
import corners from './corners.wgsl?raw';
import varyings from './varyings.wgsl?raw';
import triangles from './triangles.wgsl?raw';
import read from './read.wgsl?raw';
import grey from './grey.wgsl?raw';
import placed from './placed.wgsl?raw';
import readings from './readings.wgsl?raw';
import weights from './weights.wgsl?raw';
import plainLaw from '../../ground/plain.wgsl?raw';
import lightParts from './light-parts.wgsl?raw';
import { LIGHT_PARTS, type LightPart } from './light-parts';
import facing from './facing.wgsl?raw';
import terrainLight from './terrain-light.wgsl?raw';
import shaft from './shaft.wgsl?raw';
import sky from './sky.wgsl?raw';
import passage from './passage.wgsl?raw';
import seenSoils from '../../ground/seen.wgsl?raw';
import bed from './bed.wgsl?raw';
import transport from './transport.wgsl?raw';
import { reachableShader, withoutUnread } from './reachable';
import { substance } from '../../../../core/physics/matter/substances';
import { ACROSS, BORDER, COVERED_AT, FACETS, GROUND_CELL_M, GROUND_SIDE } from './soil';
import { SURROUNDING } from './triangles';
import phase from '../../shaders/phase.wgsl?raw';
import sunlight from './sunlight.wgsl?raw';
import shade from '../../things/shade/sample.wgsl?raw';
import soil from './soil.wgsl?raw';
import neighbours from './neighbours.wgsl?raw';
import cover from './cover.wgsl?raw';
import groundLight from './ground-light.wgsl?raw';
import { broken } from '../../../../core/result';
import { FAMILIES, family } from '../../../simulate/matter/families/index';
import { matterCode, type MatterCodeOptions } from '../compose';
import debug from '../../views/debug/reading.wgsl?raw';
import srgb from '../../shaders/srgb.wgsl?raw';
import exposure from './exposure.wgsl?raw';
import sample from './sample.wgsl?raw';
import { surfaceChannels } from './channels';
import { flat } from '../../debug-picture/code';
import footprint from './footprint.wgsl?raw';
import hit from './hit.wgsl?raw';
import pass from './pass.wgsl?raw';

export type SurfaceTarget = 'soil' | 'triangles';
type Sampled = SurfaceTarget | 'both';

const sizes = `const HALO_SIZE = ${ACROSS ** 2}u;
const BORDER = ${BORDER}i;
const SOIL_SIDE = ${GROUND_SIDE}i;
const ACROSS = ${ACROSS}i;
const FACETS = ${FACETS}u;
const NODES = ${(1 + GROUND_SIDE) ** 2}u;
const SURROUNDING = ${SURROUNDING}u;
const COVERED_AT = ${COVERED_AT}u;`;
const inBasisCode = sample.split('\n').find(line => line.startsWith('fn inBasis('))!;
const STANDING = `${shade}
@group(2) @binding(0) var<uniform> shadeView: ShadeView;
@group(2) @binding(1) var shadeDepth: texture_depth_2d_array;
@group(2) @binding(2) var shadeNear: sampler_comparison;`;
const BARE = 'fn shadeShare(frame: u32, fromEyeM: vec3f, n: vec3f, light: u32, bare: bool) -> f32 { return 1.0; }';

const view = reachableShader(flat, ['vertices', 'clip', 'corner']);
const views = [`const GROUND_CELL = ${GROUND_CELL_M}.0;`, view, debug, sunlight, sizes, weights, soil, facing, corners, varyings, vertex];

function fillSlot(source: string, name: string, body: string): string {
  const mark = '// #place ' + name;
  if (source.split(mark).length !== 2) broken('Provide one surface shader slot for ' + name);
  return source.replace(mark, body);
}

const channelIds = new Map(surfaceChannels.map((id, i) => [id.replaceAll('-', '_').toUpperCase(), i + 'u']));

function channelValues(source: string): string {
  return source.replace(/\b[A-Z][A-Z_0-9]*\b/g, name => channelIds.get(name) ?? name);
}

function buildSample(only: ReadonlySet<string> | undefined, options: MatterCodeOptions, includeReading: boolean, target: Sampled, exportChannels = false): string {
  const matter = matterCode(FAMILIES, only, { ...options, unresolved: true, layered: target === 'soil', columnar: only?.has('columnar') }).replace(/\bout\b/g, 'towardsViewer');
  const measured = matter
    .replace(/(fn lose\([^{]+\{)/, '$1 reliefSlope2 += slope2;')
    .replaceAll('return body + subScatter + (baseSpec + extraSpec);', 'reflectedSun = baseSpec + extraSpec; return body + subScatter + reflectedSun;');
  if (!measured.includes('reflectedSun =') || !measured.includes('reliefSlope2 +='))
    broken('Expose the shine in matter_sun and the slope variance in lose to surface readings');
  const familyConsts = [
    'const METAL_FAMILY = ' + family('metal') + 'u;',
    'const FRESH_SNOW = ' + substance('fine snow') + 'u;',
    'const AGED_SNOW = ' + substance('old snow') + 'u;',
    ...['grains', 'layered', 'crystal'].map(id => 'const ' + id.toUpperCase() + '_FAMILY = ' + family(id) + 'u;'),
  ];
  const head = includeReading ? [debug] : [];
  if (exportChannels) for (const [name, value] of channelIds) head.push('const ' + name + ' = ' + value + ';');
  return [srgb, ...head, ...familyConsts, 'var<private> reflectedSun: vec3f;', 'var<private> reliefSlope2: f32;',
    measured, fillSlot(sample, 'grey', includeReading ? channelValues(grey) : ''), includeReading ? exposure : '', target === 'soil' ? '' : placed, includeReading ? channelValues(readings) : ''].join('\n');
}

export function sampleCode() {
  return buildSample(undefined, { detail: 'near', extras: true, mixed: true, read: true }, true, 'both', true);
}

export function surfaceVertexCode(): string {
  return reachableShader(['const NO_ROW = 0xffffffffu;', ...views].join('\n'));
}

export function surfaceSkyCode(): string {
  return reachableShader([srgb, phase, sunlight, shaft, sky, varyings,
    `@fragment fn surfacePixel(p: SurfaceVertex) -> @location(0) vec4f {
  return skyColour(atmosphere(p.triangle), p.toEyeM, normalize(p.offsetM));
}`].join('\n'));
}

// source: OURS, a discarded pixel runs on to the end of its shader on a processor; the return after it is what ends the work
const stonesOnly = `if ((identityAtPixel.y & 0x80000000u) != 0u) {
    cover.weights = array<f32, 9>();
    cover.weights[8] = 1.0;
  }`;

function groundPlaces(mode?: 'probe' | 'resolve' | 'geometry' | 'hit'): string {
  const moved = { resolve: 'p = alongRay(vertex, shapeAtPixel.w - length(vertex.toEyeM));', geometry: 'p = enterPage(vertex);\n  if (pages[p.page].relief != 0u && !pagePlace.met) { discard; return GroundGeometry(); }',
    probe: 'p = enterPage(vertex);', hit: '' };
  const turned = { resolve: 'face.normal = shapeAtPixel.xyz;', geometry: 'if (pagePlace.met) { face.normal = pagePlace.normal; }', probe: 'if (pagePlace.met) { face.normal = pagePlace.normal; }', hit: '' };
  const pixel = mode === 'resolve' || mode === 'geometry' ? 'let fp = groundPixelSizeM(p, face.normal);\n  seenPixelM = fp;' : 'let fp = givenM;';
  // source: a facet is a chord of its ball and dips below it, by a kilometre on a whole globe; a page holds the height itself
  const height = mode && mode !== 'hit' ? 'altitudeM = select(altitudeM, pages[page].shell.z + pageHeightM(max(pages[page].relief, 1u) - 1u, p.pageUV * RELIEF_CELLS), pages[page].relief != 0u);' : '';
  return fillSlot(fillSlot(fillSlot(groundBase, 'moved', mode ? moved[mode] : ''), 'height', height), 'turned', pixel + (mode ? '\n  ' + turned[mode] : ''));
}

const asking = (text: string, target: Sampled) => target === 'both' ? text
  : text.replace(/sampleVertex\(p, (\w+), fp\)/, target === 'soil' ? 'sampleGround(p, fp, $1)' : 'sampleTriangle(p, $1, fp)');

const unasked = (text: string) => text.replace(/select\(channel, 0u, [^)]*\)/g, '0u');
// source: ground-rows.ts looseOf, no soil is loose where rain falls or anything grows
const boundSoil = (text: string) => text.replace(/^ *(?:skin\.)?optics\.loose = .*\n/gm, '');

function fragmentPass(ground: string, target: Sampled, only?: ReadonlySet<string>, far = false, standing = true, mode?: 'probe' | 'resolve' | 'geometry' | 'hit', law?: string): string {
  const rock = !only || only.has('crystal') || only.has('layered');
  const grains = !far && (!only || only.has('grains'));
  // source: compose.ts farMatterBody, far ground draws no piece of a recipe, only its mean
  const coarse = far && target === 'soil', seenAs = coarse ? withoutBlocks(cover, 'fine-pixel', 'fine', 'fine-turned', 'fine-seen') : cover;
  const layers = mode === 'geometry' ? withoutBlocks(seenAs, 'optics', 'response', 'mix', 'finish', 'tone') : seenAs;
  const deposits = fillSlot(fillSlot(layers, 'bed', rock ? bed : ''), 'transport', grains ? transport : '');
  const fromPages = mode && mode !== 'hit' && target !== 'triangles';
  const modules = [standing ? STANDING : BARE, ground, neighbours, sizes, weights, lightParts, deposits, varyings, seenSoils, withoutBlocks(passage, ...law || !fromPages ? ['told'] : [], ...target === 'triangles' ? ['under'] : [])];
  modules.push(fromPages ? reliefCover() : nodeCover);
  const probe = mode === 'probe';
  const shade = mode === 'resolve' ? 'if ((identityAtPixel.w & (1u << i)) != 0u) { visible = 0.0; }'
    : probe ? 'if (visible > 0.0) { visible *= groundShadow(shaft.sun, fp); }' : '';
  const contact = mode === 'resolve' && !law ? stonesOnly : '', spread = mode === 'resolve' && !law ? 'skin.optics.rough = lose(skin.optics.rough, pageSlope2);' : '';
  const seen = mode === 'resolve';
  // source: ground/sky.wgsl, where the way to a sun was followed over the ground itself, that and not the horizon of a smooth ball says whether it is up
  const overlooks = seen ? 'max(aboveM, 1e12 * f32(min(pages[page].relief, 1u)))' : 'max(aboveM, 0.0)';
  const around = 'if (any(landHere != vec2u(0u))) { ';
  const land = !seen ? 'readSoils(index);' : law ? `var around = skin.optics.sent;\n  ${around}${law.includes('fn paintOver(') ? 'let root = unpack4x8unorm(landHere.x).xyz; around = lawChannels(root * root);' : 'around = sentBack(index, array<vec4f, 2>(unpack4x8unorm(landHere.x), unpack4x8unorm(landHere.y)));'} }`
    : `${around}lying = array<vec4f, 2>(unpack4x8unorm(landHere.x), unpack4x8unorm(landHere.y)); }\n  let around = sentBack(index, lying);`;
  const lit = fillSlot(fillSlot(fillSlot(fillSlot(groundLight, 'land', land), 'shaft', `let shaft = shaftAt(body, i, pointM, up, aboveM, ${overlooks});`), 'lying', seen && !law ? 'var lying = ownSoils(cover.weights);' : ''), 'around',
    seen ? `let terrain = seenLight(i, around, shaft, max(dot(up, shaft.sun), 0.0) * f32((identityAtPixel.w & (1u << i)) == 0u));` : 'let terrain = terrainLight(page, p.triangle, shaft, groundRay(view, up));');
  const asked = fillSlot(withoutBlocks(lit, ...law ? ['soils', 'bumps'] : coarse ? ['bumps'] : []), 'law',
    law ? 'pixelOnPage = p;\n  var skin = lawSkin(cover, face, restM, up, altitudeM, eye, reliefPages[max(pages[page].relief, 1u) - 1u].bounds.w, fp);' : '');
  const body = fillSlot(asked, 'base', groundPlaces(mode));
  if (law) modules.push('var<private> pixelOnPage: SurfaceVertex;', law);
  if (seen) modules.push(aroundSoils);
  const source = mode === 'resolve' || mode === 'hit' ? withoutBlocks(body, 'air', 'transmission') : body;
  const light = fillSlot(fillSlot(fillSlot(source, 'contact', contact), 'intersection', probe ? `
  contactPoint = groundContact(p, face, skin.local, skin.recipe, skin.cause, fp);
  if (contactPoint.found) {
${intersection}
    skin = groundSkin(cover, area, altitudeM, face.normal, fp, cause);
  }` : spread), 'shadow', shade);
  // source: relief.ts setPaint and patterns/chip, a law gives each pixel its own colour, and none of its lands holds melt
  if (mode === 'resolve') modules.push(law ? withoutBlocks(pageMoves, 'heat') : pageMoves);
  if (mode === 'resolve' || mode === 'geometry') modules.push(groundPixel);
  if (target !== 'triangles') modules.push(phase, sunlight, shaft, soil, terrainLight, probe ? groundTrace() : '', light);
  if (target !== 'soil') modules.push(corners, triangles);
  if (target === 'both') modules.push(`fn sampleVertex(p: SurfaceVertex, channel: u32, footprintM: f32) -> SurfaceSample {
  if (p.page != NO_ROW) { return sampleGround(p, footprintM, channel); }
  return sampleTriangle(p, channel, footprintM);
}`);
  return modules.join('\n');
}

export function groundHitSampling(ground: string, standing: boolean) {
  const sample = buildSample(undefined, { groundTrace: true, detail: 'near', extras: false, mixed: false, read: false }, false, 'both');
  return [sample, fragmentPass(ground, 'both', undefined, false, standing, 'probe'), footprint].join('\n');
}

export const surfacePlainCode = (ground: string): string => surfaceHitCode(ground, undefined, 'soil', plainLaw);

export function surfaceGeometryCode(ground: string, stage: GroundStage, id?: string): string {
  if (stage === 'flat') return reachableShader(['const NO_ROW = 0xffffffffu;', ...views, identity, laidFlat].join('\n'), ['groundGeometry']);
  if (stage === 'distant') return reachableShader(['const NO_ROW = 0xffffffffu;', ...views, reliefCover(), pageEntry(true), inBasisCode, identity, distant].join('\n'), ['groundGeometry']);
  const only = new Set(id ? [id, 'columnar'] : []);
  const sample = buildSample(only, { groundTrace: true, detail: 'near', extras: false, mixed: false, read: false }, false, 'soil');
  const reject = id ? 'if (skin.recipe.family != ' + family(id) + 'u) { discard; return GroundGeometry(); }' : '';
  const entry = fillSlot(fillSlot(fillSlot(geometry, 'base', groundPlaces('geometry')), 'family', reject), 'cliff',
    'if (field.cliff == ' + Boolean(id) + ') { discard; return GroundGeometry(); }');
  const code = [reachableShader(flat, ['views']), sample, fragmentPass(ground, 'soil', only, false, false, 'geometry'), footprint, groundTrace(stage), identity, entry];
  return reachableShader(code.join('\n'), ['groundGeometry']);
}

export function surfaceHitCode(ground: string, id: string | undefined, target: SurfaceTarget, law?: string, part?: LightPart, soil: MatterCodeOptions['soil'] = true): string {
  const only = id ? new Set([id, 'columnar']) : undefined;
  const sample = buildSample(only, { detail: id ? 'near' : 'far', extras: false, mixed: false, read: false, soil }, false, target);
  const deferred = target === 'soil';
  const whole = unasked(fragmentPass(ground, target, only, !id, true, deferred ? 'resolve' : 'hit', law)), modules = soil ? whole : boundSoil(whole);
  const traced = deferred ? `
  identityAtPixel = textureLoad(groundIdentity, vec2i(p.pos.xy), 0);
  if (identityAtPixel.x != p.page + 1u || (identityAtPixel.y & 0x7fffffffu) != p.triangle) { discard; return GroundHit(); }
  var row = identityAtPixel.z;
  shapeAtPixel = bitcast<vec4f>(textureLoad(groundShape, vec2i(p.pos.xy), 0));
  let offsetM = shapeAtPixel.w - length(p.toEyeM);
  let sky = textureLoad(groundSkySeen, vec2i(p.pos.xy), 0);
  if ((sky.x & 0x800000u) != 0u) { openHere = f32(sky.x >> 24u) / 255.0; }
  returnedHere = pow(unpack4x8unorm(sky.y), vec4f(2.0));
  landHere = sky.zw;
  identityAtPixel.w |= sky.x & 0x7fffffu;` : `
  let offsetM = 0.0;
  var row: u32;
  if (p.page == NO_ROW) { row = triangles[p.triangle].row; }`;
  const reject = id ? 'if (unpack_material(row).family != ' + family(id) + 'u) { discard; return GroundHit(); }' : '';
  const entry = fillSlot(fillSlot(asking(hit, target), 'identity', traced + '\n  ' + reject), 'placement', target !== 'triangles' && !id
    ? 'if (p.page != NO_ROW) { row = soilRow(pages[p.page].body, u32(sample.placement)); }' : '');
  const parted = fillSlot(entry, 'part', part ? LIGHT_PARTS[part].leaving : '');
  const text = withoutUnread(reachableShader([reachableShader(flat, ['views']), sample, modules, footprint, deferred ? resolve : '',
    fillSlot(parted, 'seen', deferred ? 'fp = seenPixelM;' : '')].join('\n')));
  return part ? text.replace('const LIGHT_PART = 0u;', `const LIGHT_PART = ${LIGHT_PARTS[part].code}u;`) : text;
}

export function groundSkyCode(): string {
  return reachableShader(['const NO_ROW = 0xffffffffu;', ...views, reachableShader(shaft, ['atmosphere', 'starStart']), reliefCover(), pageEntry(true), inBasisCode, painted, groundSky].join('\n'), ['groundSky']);
}

export function surfaceFarCode(ground: string, target: SurfaceTarget): string {
  return reachableShader([buildSample(undefined, { detail: 'far', extras: false, mixed: false, read: false }, false, target), unasked(fragmentPass(ground, target, undefined, true)), footprint, exposure, asking(pass, target)].join('\n'));
}

export function surfaceReadCode(ground: string, only: ReadonlySet<string> | undefined, target: SurfaceTarget): string {
  const options: MatterCodeOptions = only
    ? { detail: 'near', extras: false, mixed: false, read: true }
    : { detail: 'far', extras: false, mixed: false, read: true };
  const whole = fragmentPass(ground, target, only, !only), seen = target === 'soil' ? withoutBlocks(whole, 'air', 'transmission') : whole;
  return withoutUnread(reachableShader([buildSample(only, options, true, target), seen, footprint, asking(read, target)].join('\n')));
}

export function surfaceSamplingCode(ground: string, standing = false): string {
  return [buildSample(undefined, { detail: 'near', extras: false, mixed: false, read: true }, true, 'both', true),
    fragmentPass(ground, 'both', undefined, false, standing), sky, reachableShader(footprint, ['surfacePixelSizeM'])].join('\n');
}

export const surfaceCode = (ground: string) =>
  [view, surfaceSamplingCode(ground, true), facing, vertex, fillSlot(pass, 'sky', 'if (p.page == 0x40000000u) { return skyColour(atmosphere(p.triangle), p.toEyeM, normalize(p.offsetM)); }'), read].join('\n');

export function shaderStats(text: string) {
  const code = text.replace(/\/\/[^\n]*/g, '');
  const lines = code.split('\n').filter(line => line.trim().length > 0).length;
  const branches = (code.match(/\b(?:if|switch|case|for|while|select)\b|&&|\|\|/g) ?? []).length;
  const controlBranches = (code.match(/\b(?:if|switch|case|for|while)\b/g) ?? []).length;
  const loops = (code.match(/\b(?:for|while|loop)\b/g) ?? []).length;
  return { lines, branches, controlBranches, loops };
}
