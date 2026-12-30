import { len } from '../../../core/math/vec';
import type { ClimateSample } from '../../../makers/land/climate';
import type { WaterReading } from '../../../makers/land/waters/face';
import type { PlaceWeb } from '../../../makers/life/biospheres/web';
import type { Answer, PlaceAsked, Spot, Take } from '../../../universe/address/faces';
import { periodOf, starsUnder, type Body, type StarSystem } from '../../../universe/systems/record';
import { askOf, missingStep, reading, step, type Before } from './step';

export function worldCauses(asked: PlaceAsked, bodyAt: PlaceAsked, system: StarSystem, body: Body, star: Before | undefined): Before[] {
  const host = body.kind === 'moon' ? system.bodies.find(member => member.id === body.about) : body;
  const suns = host?.about ? starsUnder(system, host.about) : [];
  const { orbit, mix } = body;
  const starStep = star ?? missingStep(asked, 'star', { kind: 'nothing-there', address: asked.address, what: 'host star' });
  return [
    { ...starStep, numbers: [...starStep.numbers, ...suns.map(sun => reading(`${sun.id} effective temperature`, sun.temperature, 'K'))], reasons: ['Host stars in the dated system record'] },
    orbit ? step(bodyAt, 'orbit', `Orbit around ${body.about}`, [reading('Semimajor axis', orbit.a, 'm'), reading('Eccentricity', orbit.e, 'ratio'),
      reading('Period', periodOf(system, body.id), 's')], ['Dated orbit and masses in the system record'])
      : missingStep(bodyAt, 'orbit', { kind: 'nothing-there', address: bodyAt.address, what: 'a bound orbit' }),
    mix ? step(bodyAt, 'matter', mix.sort, [reading('Mass', body.mass, 'kg'), reading('Iron in the solid part', mix.iron, 'share'),
      reading('Bulk water', mix.water, 'share'), reading('Retained envelope', mix.gas, 'share')], ['Condensed, delivered and retained disc material'])
      : missingStep(bodyAt, 'matter', { kind: 'part-not-in-yet', what: 'a bulk matter inventory for this body' }),
  ];
}

interface LocalReadings {
  readonly ground: Before;
  readonly elevationM: number;
  readonly climate: Answer<ClimateSample>;
  readonly water: Answer<WaterReading>;
  readonly life: Answer<PlaceWeb>;
}

export async function groundCauses(take: Take, bodyAt: PlaceAsked, tileAt: PlaceAsked, spot: Spot, local: LocalReadings): Promise<Before[]> {
  const [history, crust, minerals] = await Promise.all([
    askOf(take, 'worldPast', bodyAt), askOf(take, 'crust', bodyAt), askOf(take, 'minerals', bodyAt),
  ]);
  const dated = history.ok ? history.value.stateAt(bodyAt.moment) : history;
  const at = { ...spot, heightM: local.elevationM };
  const plate = crust.ok ? crust.value.at(at) : crust;
  const rock = minerals.ok ? minerals.value.at(at) : minerals;
  const { climate, water, life } = local;
  return [
    dated.ok ? step(bodyAt, 'inside', dated.value.tectonics, [reading('World age', dated.value.ageGyr, 'Gyr'),
      reading('Heat escaping', dated.value.heatWm2, 'W/m²'), reading('Magma production', dated.value.magmaKm3Yr, 'km³/yr'),
      reading('Core radius', dated.value.coreRadiusM, 'm')], ['World past and the interior heat and structure solver'])
      : missingStep(bodyAt, 'inside', dated.error),
    plate.ok ? step(tileAt, 'plate', plate.value.edge, [reading('Drift speed', len(plate.value.driftMS), 'm/s'),
      reading('Crust age', plate.value.crustMyr, 'Myr'), reading('Local heat flow', plate.value.heatWm2, 'W/m²')], ['Crust face sampled at the tile footprint'])
      : missingStep(tileAt, 'plate', plate.error),
    { ...local.ground, stage: 'crust', reasons: ['Ground face at the centre of the tile'] },
    dated.ok ? step(bodyAt, 'air', dated.value.shield, [reading('Pressure', dated.value.airPa, 'Pa'),
      reading('Air lost', dated.value.airLostPa, 'Pa'), reading('Equatorial magnetic field', dated.value.fieldT, 'T')], ['World past, outgassing and atmospheric escape under the star wind'])
      : missingStep(bodyAt, 'air', dated.error),
    climate.ok ? step(tileAt, 'climate', climate.value.zoneName, [reading('Annual warmth', climate.value.annualMeanKelvin, 'K'),
      reading('Annual rain', climate.value.annualRainMYr, 'm/yr'), reading('Annual runoff', climate.value.annualRunoffMYr, 'm/yr')], ['Seasonal climate at terrain elevation'])
      : missingStep(tileAt, 'climate', climate.error),
    water.ok ? step(tileAt, 'water', water.value.bodyKind, [reading('Water depth', water.value.depthM, 'm'),
      reading('Ice thickness', water.value.iceThicknessM, 'm'), ...water.value.riverDischargeM3S === undefined ? [] : [reading('River discharge', water.value.riverDischargeM3S, 'm³/s')]], [water.value.why])
      : missingStep(tileAt, 'water', water.error),
    rock.ok ? step(tileAt, 'weathering', rock.value.rock, [reading('Chemical weathering', rock.value.formation.weathering, 'index'),
      reading('Oxidation', rock.value.formation.oxidation, 'index')], [rock.value.why, 'Minerals face combines rock, local climate and crust age'])
      : missingStep(tileAt, 'weathering', rock.error),
    rock.ok ? step(tileAt, 'soil', rock.value.rock, [reading('Fertility', rock.value.soil.fertility, 'index'),
      reading('Acidity', rock.value.soil.pH, 'pH'), reading('Organic matter', rock.value.soil.organicShare, 'share')], ['Soil chemistry from the minerals face'])
      : missingStep(tileAt, 'soil', rock.error),
    life.ok ? step(tileAt, 'life', life.value.stage, [reading('Species at this point', life.value.species.length, 'count'),
      reading('Living cover', life.value.cover.share, 'share'), reading('Producer energy', life.value.energyWm2.producer, 'W/m²')], ['Life face at the centre of the tile'])
      : missingStep(tileAt, 'life', life.error),
  ];
}
