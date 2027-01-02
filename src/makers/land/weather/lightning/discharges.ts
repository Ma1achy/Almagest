import { lightSpeedUmS } from '../../../../core/physics/constants';
import { byName, draw } from '../../../../core/random/chain';
import { steps, window, words, type Moment } from '../../../../universe/time/clock';
import type { Vec3 } from '../../../shared/light/records';
import type { EmitterRecord, ExcitedSpectrum } from '../../../shared/light/adapters/emit/record';
import type { LightningFlash } from '../sky/storms/lightning';
import type { ActiveStroke } from '../sky/storms/strokes';

const plasmaLine = (name: string, um: number, fracSigma: number, watts: number, source: string): ExcitedSpectrum => {
  const nuCenterHz = lightSpeedUmS / um;
  return { form: 'line', name, nuCenterHz, sigmaHz: nuCenterHz * fracSigma, watts, basis: 'measured', source };
};

export interface LightningDischargeParams {
  readonly address: string;
  readonly flash: LightningFlash | ActiveStroke;
  readonly stormBaseM: number;
  readonly stormTopM: number;
  readonly giantAtmosphere?: boolean;
  readonly normal?: Vec3;
}

// source: Return-stroke optical peak ~2e9 W for terrestrial cloud-to-ground (Krider et al. 1968; Uman 1987; Borucki & McKay 1987); Jovian superbolts ~5e10-5e11 W (Little et al. 1999 Icarus 142, 306).
export function lightningStrokeEmitter(p: LightningDischargeParams): EmitterRecord {
  const { flash } = p;
  const isGiant = !!p.giantAtmosphere;
  const basePeakW = isGiant ? 8e10 : flash.cloudToGround ? 2.5e9 : 8e8;
  const peakPowerW = basePeakW * Math.max(0.05, flash.relativePower);
  const channelLengthM = flash.cloudToGround
    ? Math.max(800, flash.originAltitudeM)
    : Math.max(600, 0.45 * Math.max(1000, p.stormTopM - p.stormBaseM));
  // source: Hot lightning channel effective optical radiating temperature ~12,000-24,000 K (Orville 1968 J. Atmos. Sci. 25, 852).
  const plasmaTempK = isGiant ? 11500 : flash.cloudToGround ? 18000 : 14000;
  const channelAreaM2 = Math.max(50, channelLengthM * 0.35);

  const excited: readonly ExcitedSpectrum[] = isGiant
    ? [
        plasmaLine('H-alpha 656.3 nm giant storm lightning line', 0.6563, 0.008, 0.14 * peakPowerW, 'Borucki et al. 1996 Icarus 123, 336'),
        plasmaLine('H-beta 486.1 nm giant storm lightning line', 0.4861, 0.008, 0.06 * peakPowerW, 'Borucki et al. 1996 Icarus 123, 336'),
      ]
    : [
        plasmaLine('N II 500.5 nm lightning channel line', 0.5005, 0.006, 0.08 * peakPowerW, 'Orville 1968 J. Atmos. Sci. 25, 852'),
        plasmaLine('H-alpha 656.3 nm lightning channel line', 0.6563, 0.007, 0.09 * peakPowerW, 'Orville 1968 J. Atmos. Sci. 25, 852'),
        plasmaLine('O I 777.4 nm lightning near-IR triplet', 0.7774, 0.006, 0.15 * peakPowerW, 'Orville 1968 J. Atmos. Sci. 25, 852'),
      ];

  const cloudDepthM = !flash.cloudToGround || isGiant ? Math.max(400, 0.35 * (p.stormTopM - p.stormBaseM)) : 0;

  return {
    id: p.address,
    address: p.address,
    label: isGiant
      ? 'Giant-planet convective superbolt'
      : flash.cloudToGround
        ? 'Cloud-to-ground lightning stroke'
        : 'Intracloud sheet lightning',
    family: 'air-windows',
    seed: flash.key,
    areaM2: channelAreaM2,
    shape: { form: 'sphere' },
    course: {
      form: 'strokes',
      flashMoment: flash.moment,
      strokeCount: flash.strokeCount,
      relativePower: 1,
      key: flash.key,
    },
    surfaces: [{
      name: isGiant ? 'Giant-storm lightning plasma channel' : 'Lightning plasma discharge channel',
      mechanism: 'Shock-heated ionised atmospheric plasma continuum (12,000-18,000 K)',
      powerDrivenW: 0.68 * peakPowerW,
      temperatureK: plasmaTempK,
      emissivityOverride: 1,
      optics: { form: 'constant', reflectance: 0, basis: 'measured', source: 'Orville 1968 + Uman 1987' },
      basis: 'measured',
      source: isGiant ? 'Little et al. 1999 Icarus 142, 306' : 'Uman 1987 The Lightning Discharge + Orville 1968',
    }],
    volumes: cloudDepthM > 0
      ? [{
          name: 'Cloud-diffused sheet lightning volume',
          mechanism: 'Droplet and ice multiple scattering of in-cloud lightning discharge',
          thicknessM: cloudDepthM,
          temperatureK: 260,
          attenuatesBelow: false,
          optics: { form: 'constant-slab', kappaAbsPerM: 1e-5, kappaScaPerM: 0.008, asymmetryG: 0.85, basis: 'measured', source: 'Cloud droplet Mie scattering (Bohren & Huffman 1983)' },
          excited,
          basis: 'measured',
          source: 'Uman 1987 + Bohren & Huffman 1983',
        }]
      : [],
    excitedGroups: cloudDepthM === 0
      ? [{
          name: 'Lightning plasma atomic lines',
          mechanism: 'Excited N II, H-alpha and O I 777.4 nm return-stroke emission lines',
          bands: excited,
          temperatureK: plasmaTempK,
          basis: 'measured',
          source: 'Orville 1968 J. Atmos. Sci. 25, 852',
        }]
      : [],
    takesOptics: {
      form: 'constant-slab',
      kappaAbsPerM: 1e-5,
      kappaScaPerM: cloudDepthM > 0 ? 0.008 : 1e-4,
      asymmetryG: 0.85,
      source: 'Storm cloud and plasma column optics',
    },
    takesDepthM: Math.max(10, cloudDepthM || 10),
    darkBecause: `Dark, because lightning flash '${p.address}' is inactive at this moment or emits no photons in this band`,
    source: isGiant ? 'Little et al. 1999 Icarus 142, 306' : 'Uman 1987 + Orville 1968',
  };
}

export interface VolcanicLightningParams {
  readonly address: string;
  readonly seed: number;
  readonly moment: Moment;
  readonly vei: number;
  readonly plumeHeightM: number;
  readonly ashOpticalDepthV: number;
}

// source: Volcanic plume lightning scales with tephra mass flux & VEI (McNutt & Williams 2010, JVGR 195, 111; Cimarelli et al. 2014).
export function volcanicLightningEmitters(p: VolcanicLightningParams): readonly EmitterRecord[] {
  if (!(p.vei >= 1 && p.plumeHeightM > 300 && p.ashOpticalDepthV > 0.2)) return [];
  const slotTicks = steps(2);
  const win = window(p.moment, slotTicks);
  const [lo, hi] = words(win.number);
  const slotSeed = byName(p.seed ^ lo ^ hi, 'part', 'volcanic-lightning');
  const ratePerS = Math.min(4, 0.08 * Math.pow(2.4, Math.min(5, p.vei - 1)));
  const prob = 1 - Math.exp(-ratePerS * 2);
  if (draw(slotSeed, 'lightning.volcanic') >= prob) return [];

  const peakPowerW = 6e8 * Math.pow(1.8, Math.min(4, p.vei - 1)) * (0.5 + draw(slotSeed, 'lightning.power'));
  const startMoment = win.number * slotTicks + steps(0.4 * draw(slotSeed, 'lightning.offset'));
  const strokeCount = 1 + Math.floor(draw(slotSeed, 'lightning.strokes') * 3);

  return [{
    id: `${p.address}/volcanic-lightning`,
    address: `${p.address}/volcanic-lightning`,
    label: 'Volcanic ash-plume lightning',
    family: 'air-windows',
    seed: slotSeed,
    areaM2: Math.max(40, 0.08 * p.plumeHeightM),
    shape: { form: 'sphere' },
    course: {
      form: 'strokes',
      flashMoment: startMoment,
      strokeCount,
      relativePower: 1,
      key: slotSeed,
    },
    surfaces: [{
      name: 'Volcanic plume discharge plasma',
      mechanism: 'Triboelectric silicate-ash breakdown plasma continuum (15,000 K)',
      powerDrivenW: 0.7 * peakPowerW,
      temperatureK: 15000,
      emissivityOverride: 1,
      optics: { form: 'constant', reflectance: 0, basis: 'measured', source: 'McNutt & Williams 2010 JVGR 195, 111' },
      basis: 'measured',
      source: 'McNutt & Williams 2010, JVGR 195, 111',
    }],
    volumes: [{
      name: 'Electrified volcanic ash scatter volume',
      mechanism: 'Volcanic tephra scattering internal lightning discharge',
      thicknessM: Math.min(2000, 0.35 * p.plumeHeightM),
      temperatureK: 340,
      optics: { form: 'soot-power', tauV: Math.min(6, p.ashOpticalDepthV), angstromExponent: 0.6, visibleSingleAlbedo: 0.35, irSingleAlbedo: 0.05, asymmetryG: 0.65, source: 'McNutt & Williams 2010' },
      excited: [
        plasmaLine('O I 777.4 nm volcanic discharge line', 0.7774, 0.006, 0.16 * peakPowerW, 'McNutt & Williams 2010'),
        plasmaLine('Na I 589.3 nm ash-entrained sodium flash', 0.5893, 0.008, 0.08 * peakPowerW, 'McNutt & Williams 2010'),
        plasmaLine('N II 500.5 nm volcanic lightning line', 0.5005, 0.006, 0.06 * peakPowerW, 'Orville 1968'),
      ],
      basis: 'measured',
      source: 'McNutt & Williams 2010, JVGR 195, 111',
    }],
    darkBecause: 'Dark, because no volcanic plume discharge is active at this moment',
    source: 'McNutt & Williams 2010, JVGR 195, 111',
  }];
}
