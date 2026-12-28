import type { BandColour } from '../../../makers/cosmos/galaxy/spectrum/band-colours';
import type { StudyId } from './index';
import type { ShellStudyId } from './debris/shells';

type Channel = { um: number; width: number };
// source: core/physics/light/filters/cones.ts HALPHA_GAIN
export const NEBULA_HYDROGEN = 2.5;
export interface NebulaScene { id: string; name: string; kind: 'Nebula'; study: StudyId | ShellStudyId; hydrogen: number;
  channels?: readonly [Channel, Channel, Channel];
    palette?: readonly BandColour[] }

const XRAY: NebulaScene['channels'] = [{ um: 1.31e-3, width: 1.12 }, { um: 7.5e-4, width: .58 }, { um: 4.1e-4, width: .62 }];
const INFRARED: NebulaScene['channels'] = [{ um: 21, width: .3 }, { um: 34.81, width: .08 }, { um: 34.81, width: .05 }];
const NARROW: readonly BandColour[] = [{ band: 'hst.wfc3.f657n', colour: [1, .35, .1] }, { band: 'hst.acs.f555w', colour: [.05, .45, 1] }];
const NEAR: readonly BandColour[] = [{ band: 'jwst.nircam.f335m', colour: [1, 0, 0] }, { band: 'jwst.nircam.f212n', colour: [0, 1, 0] }, { band: 'jwst.nircam.f187n', colour: [0, 0, 1] }];
export interface RegionScene { id: string; name: string; kind: 'Nebula'; crafted: boolean; hydrogen: number }
export const REGIONS: readonly RegionScene[] = [
  {
    id: 'young-region',
    name: 'Star-forming region',
    kind: 'Nebula',
    crafted: false,
    hydrogen: NEBULA_HYDROGEN }, {
    id: 'young-region-pillars',
    name: 'Star-forming region with pillars',
    kind: 'Nebula',
    crafted: true,
    hydrogen: NEBULA_HYDROGEN },
];
interface Seen { centre: readonly number[]; q: number; ageMyr: number; key: number }
export function sceneRegion<R extends Seen>(regions: readonly R[], has: (r: R) => boolean = () => true): R | null {
  return regions.filter(r => r.ageMyr > 1 && r.ageMyr < 4 && has(r)).reduce<R | null>((a, r) => a && a.q >= r.q ? a : r, null);
}
const scene = (
  id: string,
  name: string,
  study: StudyId | ShellStudyId,
  light: Pick<NebulaScene, 'channels' | 'palette'> = {}
): NebulaScene => ({ id, name, kind: 'Nebula', study, hydrogen: NEBULA_HYDROGEN, ...light });

export const NEBULAE: readonly NebulaScene[] = [
  scene('remnant-elements-xray', 'Young remnant by element, X-rays', 'cassiopeia', { channels: XRAY }), scene(
    'remnant-elements-infrared',
    'Young remnant by element, infrared',
    'cassiopeia',
    { channels: INFRARED }
  ),
  scene('remnant-elements-visible', 'Young remnant by element, visible', 'cassiopeia'), scene('old-collapse', 'Old remnant of a massive star', 'old_cc'),
  scene('young-white-dwarf-remnant', 'Young remnant of a white dwarf, X-rays', 'tycho', { channels: XRAY }), scene('old-white-dwarf-remnant', 'Old remnant of a white dwarf', 'old_ia'),
  scene('planetary-ring', 'Planetary nebula, a ring', 'planetary-70'), scene('planetary-ring-narrow', 'Planetary nebula, a ring in narrow bands', 'planetary-70', { palette: NARROW }),
  scene('planetary-lobes', 'Planetary nebula, two lobes', 'planetary-17'), scene('planetary-many', 'Planetary nebula, many lobes', 'planetary-21'),
  scene('pulsar-nebula', 'Pulsar nebula', 'pulsar-late'), scene('pulsar-nebula-younger', 'Pulsar nebula, younger', 'pulsar-middle'),
  scene('pulsar-nebula-glow', 'Pulsar nebula with its wind', 'pulsar-wind'), scene(
    'pulsar-nebula-xray',
    'Pulsar nebula, torus and jets, X-rays',
    'pulsar-wind',
    { channels: [{ um: 1.24e-3, width: 1.1 }, { um: 4.1e-4, width: 1.1 }, { um: 1.4e-4, width: 1.1 }] }
  ),
  scene('cloud-edge', 'Lit edge of a cloud, near infrared', 'cloud-edge', { palette: NEAR }), scene('cloud-edge-visible', 'Lit edge of a cloud, visible', 'cloud-edge'),
  scene('remnant-torn', 'Old remnant torn by its gas', 'remnant-22'), scene('remnant-round', 'Old remnant, filaments', 'remnant-5'), scene('remnant-wide', 'Old wide remnant', 'remnant-50'),
  scene('wind-bubble', 'Bubble of a hot star', 'bubble-13'), scene('wind-bubble-clumped', 'Clumped bubble of a hot star', 'bubble-25'), scene('bow-shock', 'Bow of a runaway star', 'bubble-48'),
];
