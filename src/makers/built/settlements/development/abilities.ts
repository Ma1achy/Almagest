import type { Ability, Need } from './web';

export type StepId = 'fire' | 'farming' | 'metal' | 'steam' | 'electric' | 'atom' | 'orbit' | 'system' | 'swarm' | 'stars' | 'beyond';
export type AbilityId = StepId
  | 'pottery' | 'weaving' | 'herding' | 'masonry' | 'milling' | 'grown tools' | 'bred tools' | 'glass'
  | 'computing by current' | 'computing by light' | 'computing by flow' | 'chip works' | 'orbital smelting';
export type Pace = 'metal' | 'steam' | 'electric' | 'atom' | 'orbit' | 'fusion';

export interface Facts {
  readonly inWater: boolean;
  readonly dryLandM2: number;
  readonly oxygenShare: number;
  readonly plantsWm2: number;
  readonly farms: boolean;
  readonly leafy: boolean;
  readonly nobody: boolean;
  readonly ore: number;
  readonly woodShare: number;
  readonly fossilJ: number;
  readonly fuelGap: string | null;
  readonly nativeMetalKg: number;
  readonly ventMetalKg: number;
  readonly waterTurnsW: number;
  readonly sunW: number;
  readonly uraniumKg: number;
  readonly splits: boolean;
  readonly fissileShare: number;
  readonly systemAgeGyr: number;
  readonly waterShare: number;
  readonly temperatureK: number;
  readonly deltaVMs: number;
  readonly chemicalShare: number;
  readonly nuclearShare: number;
  readonly neighbours: number;
  readonly feedstockKg: number;
  readonly starLuminosityW: number;
  readonly swarmMostW: number;
  readonly heatMostW: number;
  readonly fleetC: number;
  readonly collects: number;
  readonly brings: ReadonlySet<StepId>;
}

const said = (x: number) => String(Number(x.toPrecision(3)));
const need = (holds: (f: Facts) => boolean, why: (f: Facts) => string): Need<Facts> => ({ holds, why });
const brought = (f: Facts, step: StepId) => f.brings.has(step);

// source: Belcher & McElwain 2008, Science 321: no fire spreads under 15 % oxygen
export const FIRE_OXYGEN = 0.15;
// source: OURS, on the scale of WorldCauses where Earth has 0.6 of ore and 0.35 of wood
const LEAST_ORE = 0.05, LEAST_WOOD = 0.02;
export const LEAST_PAYLOAD = 1e-4, LEAST_SHIP_C = 0.05, MOVES_STAR_SHARE = 0.3;

const oreNear = need(f => f.ore >= LEAST_ORE || brought(f, 'metal'), f => `ore ${said(f.ore)}: too little lies near the ground`);
const fireAtHand = need(f => !f.inWater && f.dryLandM2 > 0 && f.oxygenShare >= FIRE_OXYGEN && f.plantsWm2 > 0 || brought(f, 'metal'), () => 'without fire metal requires workable native metal');
const woodToBurn = need(f => f.woodShare >= LEAST_WOOD && f.plantsWm2 > 0 || brought(f, 'metal'), f => f.fuelGap ? `no wood for charcoal, and ${f.fuelGap}` : 'no wood for charcoal, and no coal');
const someone = need(f => !f.nobody, () => 'nobody can live here');
const coal = need(f => f.fossilJ > 0 || brought(f, 'metal'), f => f.fuelGap ? `no wood for charcoal, and ${f.fuelGap}` : 'no wood for charcoal, and no coal');
const driven = need(f => f.waterTurnsW > 0 || f.sunW > 1e9, () => 'nothing to drive it: no fuel, water, wind or light');
const chemical = need(f => f.chemicalShare >= LEAST_PAYLOAD, f => `${said(f.deltaVMs / 1000)} km/s to leave: too much for burning fuel, and they have no atom`);
const tooHeavyForFuel = need(f => f.chemicalShare < LEAST_PAYLOAD, () => 'burning fuel is enough');
const nuclearEnough = need(f => f.nuclearShare >= LEAST_PAYLOAD, f => `${said(f.deltaVMs / 1000)} km/s to leave: too much for any rocket they can build`);
const onLand = need(f => !f.inWater, () => 'surface launch works for people living under water are not reached from land');
const underWater = need(f => f.inWater, () => 'they do not live in water');
const frozen = need(f => f.temperatureK < 273.15 && f.waterShare > 0.5, () => 'no ice sheet to launch from');
const notFrozen = need(f => f.temperatureK >= 273.15 || f.waterShare <= 0.5, () => 'the sea is frozen over');

export const ABILITIES: readonly Ability<Facts, AbilityId, Pace>[] = [
  { id: 'fire', hands: 2, opens: 'burn', ways: [{ via: null, needs: [
    need(f => !f.inWater, () => 'they live in water, where nothing burns'), need(f => f.dryLandM2 > 0, () => 'there is no dry land to make a fire on'),
    need(f => f.oxygenShare >= FIRE_OXYGEN, f => `${said(f.oxygenShare * 100)} % oxygen: a fire goes out under ${FIRE_OXYGEN * 100} %`), need(f => f.plantsWm2 > 0, () => 'nothing grows that could burn')] }] },
  { id: 'farming', hands: 10, opens: 'grow food', ways: [{ via: null, needs: [need(f => f.farms,
    f => !f.leafy ? `${said(f.oxygenShare * 100)} % oxygen is too little for leaves and for those who eat them` : 'cultivation does not feed more people than wild food')] }] },
  { id: 'herding', hands: 10, opens: 'keep beasts', ways: [{ via: null, after: ['farming'] }] },
  { id: 'weaving', hands: 5, opens: 'make cloth', ways: [{ via: null, after: ['farming'] }, { via: 'from hides and sinew', needs: [someone] }] },
  { id: 'pottery', hands: 20, opens: 'make vessels', ways: [{ via: null, after: ['fire'] }, { via: 'from shell and bone', needs: [underWater, someone] }] },
  { id: 'masonry', hands: 50, opens: 'build in stone', ways: [{ via: null, after: ['farming'] }] },
  { id: 'milling', hands: 50, opens: 'grind with water or beast', ways: [{ via: null, after: ['farming', 'masonry'] }] },
  { id: 'glass', hands: 100, opens: 'melt glass', ways: [{ via: null, after: ['pottery', 'metal'], needs: [need(f => !f.inWater, () => 'they live in water')] },
    { via: 'by living things', after: ['grown tools'] }] },
  { id: 'grown tools', hands: 20, opens: 'grow tools of living stuff', ways: [{ via: 'by shaping what grows', after: ['farming'], needs: [need(f => f.inWater || f.plantsWm2 > 0, () => 'nothing grows that could be shaped')] }] },
  { id: 'bred tools', hands: 500, opens: 'breed living things into tools', ways: [{ via: 'by breeding', after: ['grown tools', 'herding'], pace: 'metal' }] },
  { id: 'metal', hands: 50, opens: 'work metal', ways: [
    { via: null, needs: [someone, oreNear, fireAtHand, woodToBurn], pace: 'metal' },
    { via: 'by coke', needs: [someone, oreNear, fireAtHand, coal], pace: 'steam' },
    // source: Vernon 1990, The Old Copper Complex: native copper can be hammered into tools without smelting.
    { via: 'by cold working', needs: [someone, need(f => f.nativeMetalKg > 0 || brought(f, 'metal'), () => 'without fire metal requires workable native metal')], pace: 'metal' },
    // source: Hannington et al. 2005, Economic Geology 100th anniversary vol.: seafloor vents lay down sulphides of copper and gold.
    { via: 'at a vent', needs: [someone, need(f => f.ventMetalKg > 0, () => 'no metal is known to lie at vents')], pace: 'metal' },
    // source: Bosecker 1997, FEMS Microbiology Reviews 20: bacteria leach metals from sulphide ore.
    { via: 'by living things', after: ['bred tools'], needs: [underWater, oreNear], pace: 'steam' },
    { via: 'by current', after: ['bred tools'], needs: [underWater, oreNear, need(f => f.waterTurnsW > 0, () => 'no current to draw metal with')], pace: 'steam' },
  ] },
  { id: 'steam', hands: 200, opens: 'raise steam', choosable: true, ways: [{ via: null, after: ['metal'], pace: 'steam', needs: [
    need(f => !f.inWater && f.oxygenShare >= FIRE_OXYGEN && f.plantsWm2 > 0 || brought(f, 'steam'), () => 'no combustion for a boiler'),
    need(f => f.fossilJ > 0 || f.woodShare >= LEAST_WOOD && f.plantsWm2 > 0, f => f.fuelGap ?? 'nothing to burn under a boiler')] }] },
  { id: 'electric', hands: 2000, opens: 'make current', choosable: true, ways: [
    { via: null, after: ['metal', 'steam'], pace: 'electric' },
    { via: 'by water currents', after: ['metal'], needs: [underWater, driven], pace: 'electric' },
    { via: 'by water and wind', after: ['metal'], needs: [need(f => !f.inWater, () => 'nothing to drive it: no fuel, water, wind or light'), driven], pace: 'electric' },
  ] },
  { id: 'atom', hands: 1e6, opens: 'split or join atoms', choosable: true, ways: [
    { via: null, after: ['electric'], needs: [need(f => f.splits, () => 'no uranium that still splits')], pace: 'atom' },
    { via: 'by fusion', after: ['electric'], pace: 'fusion', needs: [need(f => f.waterShare > 0 || brought(f, 'atom'), f => f.uraniumKg > 0
      ? `at ${said(f.systemAgeGyr)} Gyr ${said(f.fissileShare * 100)} % of the uranium still splits, and there is no water to take heavy hydrogen from`
      : 'no uranium, and no water to take heavy hydrogen from')] },
  ] },
  { id: 'computing by current', hands: 1e5, opens: 'compute by current', ways: [{ via: null, after: ['electric'], pace: 'electric' }] },
  { id: 'computing by light', hands: 1e4, opens: 'compute by light', ways: [{ via: null, after: ['glass'], needs: [need(f => f.sunW > 0, () => 'no light to compute with')], pace: 'electric' },
    { via: 'by living light', after: ['bred tools'], needs: [underWater], pace: 'electric' }] },
  { id: 'computing by flow', hands: 1e3, opens: 'compute by moving water or air', ways: [{ via: 'through fired channels', after: ['pottery', 'milling'], pace: 'steam' },
    { via: 'through grown channels', after: ['bred tools'], pace: 'steam' }] },
  { id: 'chip works', hands: 1e8, opens: 'print circuits', ways: [{ via: null, after: ['computing by current', 'glass'], pace: 'electric' }] },
  { id: 'orbit', hands: 1e7, opens: 'leave the world', choosable: true, ways: [
    { via: null, after: ['electric'], needs: [onLand, chemical], pace: 'orbit' },
    { via: 'by nuclear rockets', after: ['electric', 'atom'], needs: [onLand, tooHeavyForFuel, nuclearEnough], pace: 'orbit' },
    { via: 'from the ice', after: ['electric', 'atom'], needs: [underWater, frozen, nuclearEnough], pace: 'orbit' },
    { via: 'from the sea surface', after: ['electric', 'atom'], needs: [underWater, notFrozen, nuclearEnough], pace: 'orbit' },
  ] },
  { id: 'system', hands: 1e8, opens: 'work in space', ways: [{ via: null, after: ['orbit'], needs: [need(f => f.neighbours > 0, () => 'no moon, planet or belt is known to go to')] }] },
  { id: 'orbital smelting', hands: 1e8, opens: 'smelt in orbit', ways: [{ via: null, after: ['system', 'metal'], needs: [need(f => f.feedstockKg > 0, () => 'no loose rock to smelt')] }] },
  { id: 'swarm', hands: 1e9, opens: 'gather the light of a star', ways: [{ via: null, after: ['system'], needs: [need(f => f.swarmMostW > f.heatMostW,
    f => `${said(f.feedstockKg)} kg of loose rock and ${said(f.starLuminosityW)} W of starlight give less than their world`)] }] },
  { id: 'stars', hands: 1e9, opens: 'send ships to other stars', ways: [{ via: null, after: ['swarm', 'atom'], needs: [need(f => f.fleetC >= LEAST_SHIP_C,
    f => `${said(f.swarmMostW)} W: not enough for ships of ${LEAST_SHIP_C} c`)] }] },
  { id: 'beyond', hands: 1e9, opens: 'move a star', ways: [{ via: null, after: ['stars'], needs: [need(f => f.collects > MOVES_STAR_SHARE,
    f => `mirrors for ${said(f.collects * 100)} % of the star: too few to move it`)] }] },
];
