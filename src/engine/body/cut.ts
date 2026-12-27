/**
 * Parts whose text stands among another's: where a scene has none of what they draw, their few entries are left empty, so that the graphics driver has nothing of them to compile. Such a part has no
 * text of its own, only its name in the set. Nothing in the picture changes by it: without a ball of gas, a tilted ring or a body of mist these functions are never reached, or give nothing.
 */
import type { PartLayer, TracePart } from './trace-part.gpu';
import type { BodyScene } from './scene';

const EMPTY: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  mist: { mist_gather: 'mist_hits = 0u;', mist_met: 'return o;', mist_walk: 'return MistHit(vec3f(0.0), 1.0, 0.0);', mist_depth: 'return 0.0;' },
  // A living planet of gas (kinds/planet/living/shaders/giant.wgsl): the trace asks for it only where `kind` says so.
  gas: { giant_meet: 'return GiantHit();', giant_light: 'return vec3f(0.0);', giant_rim: 'return vec3f(0.0);', giant_tail: 'return vec3f(0.0);' },
  // Rings that need not lie flat (ring-tilted.wgsl). Their number stands before each use.
  tilted: { tilt_depth: 'return 0.0;', tilts_meet: '' },
  // What only the known systems have (ring.wgsl, `kind` 1 to 4): arcs and ovals, the forms of Saturn's, the clumps of a young ring. Rings made from a planet's record are of kind 0, even all round.
  ringforms: { ring_round: 'return vec2f(r, 1.0);', ring_formed: 'return RingForm(0.0, 0.0, 0.0, 0.0);', ring_relief: 'return 1.0;', ring_clumps: 'return 0.0;' },
};
/** The trace's text without what is not among `ids`. */
export function cutTo(text: string, ids: readonly string[]): string {
  for (const [id, functions] of Object.entries(EMPTY)) if (!ids.includes(id)) for (const [name, does] of Object.entries(functions)) {
    const from = text.indexOf(`\nfn ${name}(`); if (from < 0) { if (id === 'mist') throw new Error(`The trace has no function ${name}`); continue; }
    const open = text.indexOf('{\n', from), end = text.indexOf('\n}\n', open); if (open < 0 || end < 0) throw new Error(`The function ${name} does not end`);
    text = `${text.slice(0, open)}{ ${does} }${text.slice(end + 2)}`;
  }
  return text;
}
const only = (id: string): TracePart => ({ id, module: '', at: {} });
export const gasBallPart = only('gas'), tiltedPart = only('tilted'), ringFormsPart = only('ringforms');
/** A part that is only a name: nothing to bind and nothing to write. */
export class CutLayer implements PartLayer { constructor(readonly part: TracePart) {} wanted() { return true; } write(): void {} entries(): GPUBindGroupEntry[] { return []; } destroy(): void {} }
export const hasGas = (s: BodyScene) => s.spheres.some(x => x.planet?.giant), hasTilted = (s: BodyScene) => s.spheres.some(x => x.tilted);
/** Rings of these names are as even all round as those made from a record (kinds/ring/systems.ts, kind 0; tests/unit/trace-size.test.ts holds them to it). */
export const EVEN_RINGS: readonly (string | undefined)[] = [undefined, 'rock', 'wide'];
export const hasRingForms = (s: BodyScene) => s.spheres.some(x => x.ring && !EVEN_RINGS.includes(x.ring.like));
