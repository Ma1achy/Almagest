/** Ready scenes at one body of a star system: what the system is made from, and from where one looks. The same list serves the app and the picture tools. */
import { DISCS, type DiscState } from '../universe/systems/hole';
import type { SavedSystem } from '../session/star-system';
import { MILKY_WAY_KPC_PER_UNIT as K, SUN_POSITION } from '../photometric/milky-way';
import type { V3 } from './travel';

export interface Place { id: string; name: string; kind: string; system: SavedSystem;
  /** Of the main body: degrees above the plane it turns in, and how many of its radii away; a hole's radius is that of its shadow. */ above: number; radii: number;
  /** Wait for a flare on this side. */ flare?: true; /** Opened by its name only, not in the page's list. */ unlisted?: true }
const beside: V3 = [SUN_POSITION[0] + 4e-4, SUN_POSITION[1] - 3e-4, SUN_POSITION[2] + 1e-4];
// So heavy a hole has no place beside the Sun: above the disc, with the whole galaxy behind it.
const over: V3 = [8 / K, 0, 5 / K], hole = (id: string, name: string, above: number, far: number, disc: DiscState = 'thin'): Place => ({ id, name, kind: 'Black hole', above, radii: far / Math.sqrt(27), system: { seed: 1, mass: DISCS[disc].massSun, age: 10, metals: 0, fed: DISCS[disc].eddington, ...(disc === 'thin' ? {} : { disc }), at: over } });
/** In a galaxy, beside the first of its young stars' jets: how many there are (0 is the switch: none), how far one stands, pc. */
export const JETS = { id: 'young-star-jets', name: 'Jets of a young star', kind: 'Jets', galaxy: 'spiral', count: 8, farPc: 1.6 } as const;
export const PLACES: readonly Place[] = [
  { id: 'sun-like-star', name: 'Sun-like star', kind: 'Star', above: 10, radii: 3.2, system: { seed: 7, mass: 1, age: 4.6, metals: 0, stars: 1, at: beside } },
  { id: 'red-dwarf-flare', name: 'Red dwarf with a flare', kind: 'Star', above: 10, radii: 3.2, flare: true, system: { seed: 15, mass: .2, age: .02, metals: 0, stars: 1, at: beside } },
  // Giants are made from their light over the Sun's; the mass follows from the age. As the study's red giant (3900 K, cells .056 of its radius) and its supergiant (3600 K); from 7.5 radii one stands outside the supergiant's veil.
  { id: 'red-giant', name: 'Red giant', kind: 'Star', above: 7, radii: 3.2, system: { seed: 5, mass: 1, light: 1500, age: 1, metals: 0, stars: 1, at: beside } },
  { id: 'red-supergiant', name: 'Red supergiant', kind: 'Star', above: 8, radii: 7.5, system: { seed: 21, mass: 1, light: 5e4, age: .02, metals: 0, stars: 1, at: beside } },
  hole('black-hole-low', 'Black hole, 5° above its disc', 5, 60), hole('black-hole', 'Black hole, 30° above its disc', 30, 75), hole('black-hole-high', 'Black hole, 80° above its disc', 80, 75),
  hole('black-hole-opaque', 'Black hole with an opaque disc', 5, 60, 'opaque'), 
  // From 5 degrees its middle and lower bands are up to 23 % too bright beside the study; unlisted until the cause is found.
  { ...hole('black-hole-thick', 'Black hole with a thick disc', 5, 110, 'thick'), unlisted: true },
];
/**
 * Jets of a galaxy's nucleus: a stored flow (volume/flow.ts) at the middle of an elliptical galaxy, seen in the radio bands it holds. A piece is exact only from the direction it was lit
 * for, `seen` of its file, from the eye to the piece in the frame of the box; the camera starts on that line. `lumLsun` is nu L_nu at 1.4 GHz, a usual one for such a source [A].
 */
export interface FlowPlace { id: string; name: string; kind: 'Jets'; galaxy: string; flow: { piece: string; seed: number; lengthPc: number; lumLsun: number }; /** The same flow in other light: its piece and its luminosity. */ also?: { piece: string; lumLsun: number }; dims: V3; seen: V3; /** Where to look, cells from the origin along the box. */ look: number;
  /** How far one stands, in lengths of the box. */ far: number; /** Bands to open in; none: the galaxy's own. */ bandsUm?: V3 }
const RADIO_UM: V3 = [299792.458 / .15, 299792.458 / 1.4, 299792.458 / 8];
// Not in accepted.json yet: the engine's own picture of them has not been compared with the study's.
export const FLOW_PLACES: readonly FlowPlace[] = [
  { id: 'radio-plume', name: 'Radio galaxy with slow plumes', kind: 'Jets', galaxy: 'elliptical', flow: { piece: 'radio-plume', seed: 31, lengthPc: 144000, lumLsun: 2e7 }, dims: [512, 128, 128], seen: [.5, .797662, .337246], look: 0, far: 1.6, bandsUm: RADIO_UM },
  { id: 'radio-tail', name: 'Radio galaxy with bent jets', kind: 'Jets', galaxy: 'elliptical', flow: { piece: 'radio-tail', seed: 2, lengthPc: 72000, lumLsun: 2e7 }, dims: [288, 128, 128], seen: [.169788, .299626, .938827], look: 120, far: 1.8, bandsUm: RADIO_UM },
  { id: 'radio-double', name: 'Radio galaxy with two lobes', kind: 'Jets', galaxy: 'elliptical', flow: { piece: 'radio-double', seed: 21, lengthPc: 86400, lumLsun: 2e8 }, dims: [576, 128, 128], seen: [.309017, .875981, .370359], look: 0, far: 1.4, bandsUm: RADIO_UM },
  // Its visible light is 14.9 times its radio light in nu L_nu, from the solve.
  { id: 'galaxy-jet', name: 'Jet of a giant elliptical galaxy', kind: 'Jets', galaxy: 'elliptical', flow: { piece: 'm87-eye', seed: 6, lengthPc: 2400, lumLsun: 3e8 }, also: { piece: 'm87-radio', lumLsun: 2e7 }, dims: [416, 64, 64], seen: [-.939687, -.307816, -.14912], look: 175, far: 1.2 },
];
