import { describe, expect, it, vi } from 'vitest';
import { childFrame, convert, PC_PER_KM, positionAt, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { stuffById } from '../../../../../src/core/physics/matter/substances/face';
import { failed, succeeded } from '../../../../../src/core/result';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene, Shape } from '../../../../../src/engine/render/debug-picture/scene';
import { STEP } from '../../../../../src/makers/shared/small/ladder';
import type { Plug } from '../../../../../src/session/plug/contract';
import { facesFor } from '../../../../../src/session/plug/faces';
import { plugFaults } from '../../../../../src/session/plug/register';
import type { Faces, Take } from '../../../../../src/universe/address/faces';
import { NONE } from '../../../../../src/universe/common';
import { SECOND, steps } from '../../../../../src/universe/time/clock';
import { flightFrames } from '../../../../../src/universe/time/scene-frames';
import { inwardSteps } from '../../../../../src/kinds/life/microscopic/gives';
import { formatInwardAddress, inwardFrameChain, splitInwardAddress } from '../../../../../src/kinds/life/microscopic/inward/address';
import { buildInwardProfile, microbesPerMlFromYield, resolveStuff } from '../../../../../src/kinds/life/microscopic/inward/chemistry';
import { inwardFields } from '../../../../../src/kinds/life/microscopic/inward/fields';
import { stepAt, walkLadder } from '../../../../../src/kinds/life/microscopic/inward/ladder';
import { airViscosityPaS, eyeForScale, inwardMotionAt, latticeVibrationAmplitudeM, waterViscosityPaS } from '../../../../../src/kinds/life/microscopic/inward/physics';
import { inwardDoctor, inwardVerb } from '../../../../../src/kinds/life/microscopic/inward/verb';
import { anchorOf, inwardWorld, pointUnder, structureShape } from '../../../../../src/kinds/life/microscopic/inward/world';
import inwardPlug from '../../../../../src/kinds/life/microscopic/plug';

const PLACE = '10/273/448/247/0>8/12/3/0/17>A1';
const LEAF_PLACE = `${PLACE}>thing leaf-1`;
const PEBBLE_PLACE = `${PLACE}>thing pebble-4`;
const POND_PLACE = `${PLACE}>thing pond-2`;
const CREATURE_PLACE = `${PLACE}>thing creature-7`;
const KILN_PLACE = `${PLACE}>thing kiln-0`;
const MOMENT = 100n * SECOND;

function mockUniversePlugs(options: {
  readonly temperatureK?: number;
  readonly wet?: number;
  readonly minerals?: Readonly<Record<string, number>>;
  readonly productionGM2Yr?: number;
  readonly withBodies?: boolean;
} = {}): readonly Plug[] {
  const temperatureK = options.temperatureK ?? 291;
  const wet = options.wet ?? 0.2;
  const mineralMix = options.minerals ?? { quartz: 0.55, albite: 0.30, biotite: 0.15 };
  const productionGM2Yr = options.productionGM2Yr ?? 320;

  const substancesFace: Faces['substances'] = {
    of: async () => succeeded({
      at: () => succeeded({
        recipe: {
          family: 0, form: 0, flags: 0, seed: 1,
          sub: [0, 0, 0, 0] as const, share: [1, 0, 0, 0] as const,
          film: 0, filmUm: 0, rough: 0.4, reliefM: 0.002,
          piece: { length: 0, height: 0, depth: 0, joint: 0 },
          answers: { heat: 0, water: 0, wind: 0, life: 0, touch: 0, time: 0, radiation: 0 },
          thickM: 0, own: [],
        },
        sound: { densityKgM3: 2650, youngPa: 9e10, poisson: 0.1, lossFactor: 0.002, heat: { heldJKgK: 740, ledWMK: 7.7 }, bed: null, roughnessM: 0.002, wet: 0, frozen: false } as never,
        wet,
        kelvin: temperatureK,
        age: 0.4,
        why: 'test ground sample',
        minerals: mineralMix,
      }),
      stuff: ({ id }) => {
        const found = stuffById(id);
        return found.ok ? found : failed({ kind: 'nothing-there', address: PLACE, what: id });
      },
      material: () => failed({ kind: 'part-not-in-yet', what: 'test material' }),
    }),
  };

  const substancesPlug: Plug = {
    id: 'test-substances',
    name: 'Test substances',
    ticket: 'test',
    gives: { substances: { open: async () => substancesFace } },
  };

  const mineralsFace: Faces['minerals'] = {
    of: async () => succeeded({
      bodyId: 'A1',
      radiusM: 6.371e6,
      profile: { warmthK: temperatureK } as never,
      at: () => succeeded({
        rock: 'granite pebble bed',
        rockId: 'granite',
        why: 'quartz-feldspar alluvium',
        formation: {
          regime: 'wet-world', stratum: 'sediment', meltFraction: 0, crustAgeGyr: 2.1,
          excavatedDepthM: 0, weathering: 0.4, oxidation: 0.5, spaceWeathering: 0, iceCover: 0,
        },
        minerals: mineralMix,
        ices: { totalShare: 0, dominantKind: 'none', shares: {} },
        soil: { organicShare: 0.02 },
        matter: { base: 'quartz', secondary: 'albite', coat: 'dirt', coatShare: 0.1, grainM: 4e-4, roughness: 0.4, iceShare: 0 },
      } as never),
    }),
  };

  const mineralsPlug: Plug = {
    id: 'test-minerals',
    name: 'Test minerals',
    ticket: 'test',
    gives: { minerals: { open: async () => mineralsFace } },
  };

  const lifeFace: Faces['life'] = {
    of: async () => succeeded({
      web: () => succeeded({
        species: [{ record: { role: 'producer' }, growsGM2Yr: productionGM2Yr }],
      } as never),
      numbers: () => failed({ kind: 'part-not-in-yet', what: 'test numbers' }),
      fuels: () => failed({ kind: 'part-not-in-yet', what: 'test fuels' }),
    }),
  };

  const lifePlug: Plug = {
    id: 'test-life',
    name: 'Test life',
    ticket: 'test',
    gives: { life: { open: async () => lifeFace } },
  };

  const bodiesFace: Faces['bodies'] = {
    of: async () => succeeded({
      grown: ({ species }) => succeeded({
        speciesId: species,
        coat: { word: 'chitin' },
      } as never),
    }),
  };

  const bodiesPlug: Plug = {
    id: 'test-bodies',
    name: 'Test bodies',
    ticket: 'test',
    gives: { bodies: { open: async () => bodiesFace } },
  };

  return options.withBodies
    ? [inwardPlug, substancesPlug, mineralsPlug, lifePlug, bodiesPlug]
    : [inwardPlug, substancesPlug, mineralsPlug, lifePlug];
}

describe('inward: cells, atoms and nuclei', () => {
  it('round-trips every named step and names an unknown step as an address fault', () => {
    const segments = inwardSteps.map((step, index) => ({ step, index }));
    const address = formatInwardAddress(LEAF_PLACE, segments);
    expect(splitInwardAddress(address)).toEqual(succeeded({ place: LEAF_PLACE, segments }));
    expect(splitInwardAddress('inward unknown:0')).toEqual(failed({ kind: 'not-an-inward-address', address: 'inward unknown:0' }));
  });

  it('keeps a named schematic mark for every structure', () => {
    expect(structureShape).toEqual({
      atom: Shape.disc, cell: Shape.disc, crystal: Shape.square, fibre: Shape.disc, grain: Shape.square,
      microbe: Shape.disc, molecule: Shape.diamond, nucleus: Shape.cross, organelle: Shape.disc, pebble: Shape.square,
    });
  });

  it('passes plug soundness checks with zero faults', () => {
    expect(plugFaults([inwardPlug])).toEqual([]);
    expect(plugFaults(mockUniversePlugs())).toEqual([]);
  });

  it('proof: walks from a leaf at 0.1 m to one Mg atom and Mg-24 nucleus and back without a cut', async () => {
    const list = mockUniversePlugs({ temperatureK: 293 });
    const reader: Plug = { id: 'reader', name: 'Reader', ticket: 'test', reads: ['inward'] };
    const take = facesFor([...list, reader], { seed: 42, how: NONE })(reader);
    const face = await take('inward');
    expect(face.ok).toBe(true);
    if (!face.ok) return;

    const opened = await face.value.of({ address: LEAF_PLACE, moment: MOMENT });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    const down = opened.value.walk(0.1, 1.7e-14);
    expect(down.ok).toBe(true);
    if (!down.ok) return;
    const { steps: walked, conserved } = down.value;

    const seenSteps = new Set(walked.map(s => s.step));
    expect(seenSteps.has('grain')).toBe(true);
    expect(seenSteps.has('cell')).toBe(true);
    expect(seenSteps.has('fibre')).toBe(true);
    expect(seenSteps.has('molecule')).toBe(true);
    expect(seenSteps.has('atom')).toBe(true);
    expect(seenSteps.has('nucleus')).toBe(true);

    for (let i = 1; i < walked.length; i++) {
      const ratio = walked[i - 1]!.sizeM / walked[i]!.sizeM;
      expect(ratio).toBeGreaterThan(1);
      expect(ratio).toBeLessThanOrEqual(STEP * 1.05);
      expect(walked[i]!.cause.length).toBeGreaterThan(0);
      expect(walked[i]!.law.length).toBeGreaterThan(0);
    }

    const atom = walked.find(s => s.step === 'atom')!;
    expect(atom.element).toBe('Mg');
    expect(atom.atomicNumber).toBe(12);
    expect(atom.eye.schematic).toBe(true);
    expect(atom.eye.label).toContain('no instrument sees this');

    const nucleus = walked.find(s => s.step === 'nucleus')!;
    expect(nucleus.element).toBe('Mg');
    expect(nucleus.massNumber).toBe(24);
    expect(nucleus.eye.schematic).toBe(true);

    const directAtom = opened.value.ofAddress(atom.address);
    expect(directAtom.ok).toBe(true);
    if (directAtom.ok) {
      expect(directAtom.value.address).toBe(atom.address);
      expect(directAtom.value.element).toBe(atom.element);
      expect(directAtom.value.step).toBe('atom');
    }

    expect(conserved.grainShareSum).toBeCloseTo(1, 12);
    expect(conserved.elementShareSum).toBeCloseTo(1, 12);
    expect(conserved.maxShareDelta).toBeLessThan(1e-12);

    const up = opened.value.walk(1.7e-14, 0.1);
    expect(up.ok).toBe(true);
    if (up.ok) {
      expect(up.value.steps.length).toBe(walked.length);
      expect(up.value.steps[0]!.step).toBe('nucleus');
      expect(up.value.steps[up.value.steps.length - 1]!.step).toBe('grain');
      for (let i = 1; i < up.value.steps.length; i++) {
        const ratio = up.value.steps[i]!.sizeM / up.value.steps[i - 1]!.sizeM;
        expect(ratio).toBeGreaterThan(1);
        expect(ratio).toBeLessThanOrEqual(STEP * 1.05);
      }
    }
  });

  it('gives the exact same grain from the same address by two ways and conserves mineral shares', async () => {
    const mineralMix = { quartz: 0.55, albite: 0.30, biotite: 0.15 };
    const list = mockUniversePlugs({ minerals: mineralMix });
    const reader: Plug = { id: 'reader', name: 'Reader', ticket: 'test', reads: ['inward'] };
    const take = facesFor([...list, reader], { seed: 99, how: NONE })(reader);
    const face = await take('inward');
    expect(face.ok).toBe(true);
    if (!face.ok) return;

    const opened = await face.value.of({ address: PEBBLE_PLACE, moment: MOMENT });
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    const grains = opened.value.children(PEBBLE_PLACE);
    expect(grains.ok).toBe(true);
    if (!grains.ok) return;

    expect(grains.value.length).toBe(3);
    const shareSum = grains.value.reduce((acc, g) => acc + g.share, 0);
    expect(shareSum).toBeCloseTo(1, 12);
    expect(grains.value.find(g => g.kind === 'quartz')?.share).toBeCloseTo(0.55, 12);
    expect(grains.value.find(g => g.kind === 'albite')?.share).toBeCloseTo(0.30, 12);
    expect(grains.value.find(g => g.kind === 'biotite')?.share).toBeCloseTo(0.15, 12);

    const targetGrain = grains.value[1]!;
    const byDirect = opened.value.ofAddress(targetGrain.address);
    const reopened = await face.value.of({ address: targetGrain.address, moment: MOMENT });
    expect(byDirect.ok && reopened.ok).toBe(true);
    if (byDirect.ok && reopened.ok) {
      const byFace = reopened.value.step(byDirect.value.sizeM);
      expect(byFace.ok).toBe(true);
      if (byFace.ok) {
        expect(byDirect.value.address).toBe(byFace.value.address);
        expect(byDirect.value.name).toBe(byFace.value.name);
        expect(byDirect.value.motion.displacementM).toEqual(byFace.value.motion.displacementM);
        expect(byDirect.value.shares).toEqual(byFace.value.shares);
      }
    }
  });

  it('scales thermal motion and viscosity physically with warmth and universe clock moment', () => {
    expect(waterViscosityPaS(340)).toBeLessThan(waterViscosityPaS(280));
    expect(airViscosityPaS(400)).toBeGreaterThan(airViscosityPaS(250));

    const coldWater = inwardMotionAt({
      seed: 17, moment: MOMENT, radiusM: 1e-6, massKg: 4e-15, temperatureK: 278,
      medium: 'water', soundSpeedMS: 1480, densityKgM3: 1000, swimmerKind: 'rod',
    });
    const warmWater = inwardMotionAt({
      seed: 17, moment: MOMENT, radiusM: 1e-6, massKg: 4e-15, temperatureK: 310,
      medium: 'water', soundSpeedMS: 1480, densityKgM3: 1000, swimmerKind: 'rod',
    });
    expect(warmWater.diffusionM2S).toBeGreaterThan(coldWater.diffusionM2S);
    expect(warmWater.speedMS).toBeGreaterThan(coldWater.speedMS);

    const later = inwardMotionAt({
      seed: 17, moment: MOMENT + steps(1.5), radiusM: 1e-6, massKg: 4e-15, temperatureK: 310,
      medium: 'water', soundSpeedMS: 1480, densityKgM3: 1000, swimmerKind: 'rod',
    });
    expect(later.displacementM).not.toEqual(warmWater.displacementM);

    const coldLattice = latticeVibrationAmplitudeM(100, 28 * 1.6605e-27, 5800, 2650);
    const hotLattice = latticeVibrationAmplitudeM(400, 28 * 1.6605e-27, 5800, 2650);
    expect(hotLattice / coldLattice).toBeCloseTo(2, 6);
  });

  it('keeps a nanometre and femtometre exact in child frames on a planet 100 Mpc away', () => {
    const pcPerM = PC_PER_KM / 1000;
    const universe = universeFrame('universe');
    const galaxy = childFrame(universe, {
      id: '10/273/448/247/0', kind: 'galaxy', unitPc: 1,
      cell: [100, -40, 25], offset: [320, 140, -80], radius: 30000,
    });
    const system = childFrame(galaxy, {
      id: '10/273/448/247/0>8/12/3/0/17', kind: 'system', unitPc: pcPerM,
      offset: [8200, -1400, 20], radius: 1e13,
    });
    const planet = childFrame(system, {
      id: PLACE, kind: 'body', unitPc: pcPerM,
      offset: [1.496e11, 0, 0], radius: 6.371e6,
    });
    const thing = childFrame(planet, {
      id: LEAF_PLACE, kind: 'body', unitPc: pcPerM,
      offset: [6.371e6, 0, 0], radius: 0.2,
    });

    const atomFrame = inwardFrameChain(thing, LEAF_PLACE, [
      { segment: { step: 'cell', index: 0 }, offsetM: [0.002, -0.001, 0], sizeM: 3.8e-5 },
      { segment: { step: 'molecule', index: 2 }, offsetM: [1e-6, 2e-6, 0], sizeM: 1.5e-9 },
      { segment: { step: 'atom', index: 0 }, offsetM: [3e-10, -2e-10, 0], sizeM: 2.8e-10 },
    ]);
    const nucleusFrame = inwardFrameChain(atomFrame, formatInwardAddress(LEAF_PLACE, [
      { step: 'cell', index: 0 }, { step: 'molecule', index: 2 }, { step: 'atom', index: 0 },
    ]), [
      { segment: { step: 'nucleus', index: 0 }, offsetM: [0, 0, 0], sizeM: 6e-15 },
    ]);

    const pointInAtom = positionAt(atomFrame, [1, 0, 0]);
    const back = convert(convert(pointInAtom, nucleusFrame), atomFrame);
    expect(back.offset[0]).toBeCloseTo(1, 12);
    expect(Math.abs(back.offset[1])).toBeLessThan(1e-12);
    expect(atomFrame.unitPc / pcPerM).toBeCloseTo(2.8e-10, 20);
    expect(nucleusFrame.unitPc / pcPerM).toBeCloseTo(6e-15, 25);
  });

  it('derives water drop microbes from life yield, enforces coarse-under-fine, and gates imagined chemistry', async () => {
    const list = mockUniversePlugs({ wet: 1, productionGM2Yr: 400, temperatureK: 290 });
    const reader: Plug = { id: 'reader', name: 'Reader', ticket: 'test', reads: ['inward'] };
    const takeOff = facesFor([...list, reader], { seed: 7, how: NONE })(reader);
    const faceOff = await takeOff('inward');
    expect(faceOff.ok).toBe(true);
    if (!faceOff.ok) return;

    const pond = await faceOff.value.of({ address: POND_PLACE, moment: MOMENT });
    expect(pond.ok).toBe(true);
    if (pond.ok) {
      const drop = pond.value.step(1e-3);
      expect(drop.ok).toBe(true);
      if (drop.ok) {
        expect(drop.value.microbesPerMl).toBeCloseTo(microbesPerMlFromYield(400, 290), 6);
        expect(drop.value.parentOffsetM).toBe(0);
      }
      const microbes = pond.value.children(formatInwardAddress(POND_PLACE, [{ step: 'grain', index: 0 }]));
      expect(microbes.ok).toBe(true);
      if (microbes.ok) {
        expect(microbes.value.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1, 12);
      }
    }

    const solidPebble = await faceOff.value.of({ address: PEBBLE_PLACE, moment: MOMENT });
    expect(solidPebble.ok).toBe(true);
    if (solidPebble.ok) {
      const grainStep = solidPebble.value.step(5e-4);
      expect(grainStep.ok).toBe(true);
      if (grainStep.ok) {
        expect(grainStep.value.parentOffsetM).toBeGreaterThan(0);
        expect(grainStep.value.parentOffsetM).toBe(grainStep.value.errorM);
      }
    }

    const kilnOff = await faceOff.value.of({ address: KILN_PLACE, moment: MOMENT });
    expect(kilnOff.ok).toBe(false);
    if (!kilnOff.ok) expect(kilnOff.error.kind).toBe('off');

    const takeOn = facesFor([...list, reader], { seed: 7, how: { ...NONE, imagined: 1 } })(reader);
    const faceOn = await takeOn('inward');
    expect(faceOn.ok).toBe(true);
    if (faceOn.ok) {
      const kilnOn = await faceOn.value.of({ address: KILN_PLACE, moment: MOMENT });
      expect(kilnOn.ok).toBe(true);
      if (kilnOn.ok) {
        const atom = kilnOn.value.step(1e-10);
        expect(atom.ok).toBe(true);
        if (atom.ok) expect(atom.value.element).toBe('Si');
      }
    }
  });

  it('uses bodies face when available and reports missing bodies cleanly when not in yet', async () => {
    const reader: Plug = { id: 'reader', name: 'Reader', ticket: 'test', reads: ['inward'] };

    const withoutBodies = facesFor([...mockUniversePlugs({ withBodies: false }), reader], { seed: 5, how: NONE })(reader);
    const f1 = await withoutBodies('inward');
    expect(f1.ok).toBe(true);
    if (f1.ok) {
      const c1 = await f1.value.of({ address: CREATURE_PLACE, moment: MOMENT });
      expect(c1.ok).toBe(true);
      if (c1.ok) {
        const s1 = c1.value.step(2e-5);
        expect(s1.ok).toBe(true);
        if (s1.ok) expect(s1.value.cause).toContain('bodies face not in yet');
      }
    }

    const withBodies = facesFor([...mockUniversePlugs({ withBodies: true }), reader], { seed: 5, how: NONE })(reader);
    const f2 = await withBodies('inward');
    expect(f2.ok).toBe(true);
    if (f2.ok) {
      const c2 = await f2.value.of({ address: CREATURE_PLACE, moment: MOMENT });
      expect(c2.ok).toBe(true);
      if (c2.ok) {
        const s2 = c2.value.step(2e-5);
        expect(s2.ok).toBe(true);
        if (s2.ok) expect(s2.value.cause).toContain('grown body creature-7 (chitin)');
      }
    }
  });

  it('reports honest faults for bad scale, sub-nucleon scale, and missing substances face', async () => {
    const stuff = resolveStuff('quartz', PEBBLE_PLACE);
    expect(stuff.ok).toBe(true);
    if (!stuff.ok) return;
    const profile = buildInwardProfile({
      address: PEBBLE_PLACE, seed: 3, subject: 'rock', stuffId: 'quartz', stuff: stuff.value,
      temperatureK: 290, cause: 'test quartz',
    });

    const zero = stepAt(profile, 0, MOMENT);
    expect(zero.ok).toBe(false);
    if (!zero.ok) expect(zero.error.kind).toBe('outside-law');

    const quark = stepAt(profile, 1e-17, MOMENT);
    expect(quark.ok).toBe(false);
    if (!quark.ok) expect(quark.error.kind).toBe('part-not-in-yet');

    const reader: Plug = { id: 'reader', name: 'Reader', ticket: 'test', reads: ['inward'] };
    const noSubs = facesFor([inwardPlug, reader], { seed: 1, how: NONE })(reader);
    const openedFace = await noSubs('inward');
    expect(openedFace.ok).toBe(true);
    if (openedFace.ok) {
      const ans = await openedFace.value.of({ address: PEBBLE_PLACE, moment: MOMENT });
      expect(ans.ok).toBe(false);
      if (!ans.ok) expect(ans.error.kind).toBe('not-in-yet');
    }

    expect(splitInwardAddress('not-valid>inward bad').ok).toBe(false);
  });

  it('exposes working verb, proof, why, doctor, fields, and FlatScene world level', async () => {
    const list = mockUniversePlugs();
    const reader: Plug = { id: 'reader', name: 'Reader', ticket: 'test', reads: ['inward'] };
    const take = facesFor([...list, reader], { seed: 12, how: NONE })(reader);

    const proof = await inwardVerb({
      args: ['proof'], flags: {}, seed: 12, how: NONE, moment: MOMENT, address: LEAF_PLACE, take,
    });
    expect(proof.ok).toBe(true);
    if (proof.ok) {
      const value = proof.value as { readonly atomElement: string; readonly directMatchesWalk: boolean; readonly atomSchematic: boolean };
      expect(value.atomElement).toBe('Mg');
      expect(value.directMatchesWalk).toBe(true);
      expect(value.atomSchematic).toBe(true);
    }

    const why = await inwardVerb({
      args: ['why', '1e-10'], flags: {}, seed: 12, how: NONE, moment: MOMENT, address: LEAF_PLACE, take,
    });
    expect(why.ok).toBe(true);
    if (why.ok) expect(String(why.value)).toContain('Drawn: no instrument sees this');

    expect(inwardDoctor({ address: LEAF_PLACE }).state).toBe('healthy');
    expect(inwardDoctor({ address: null }).state).toBe('late');

    expect(inwardFields.length).toBeGreaterThanOrEqual(4);
    const stepField = inwardFields.find(f => f.id === 'ground.inwardStep')!;
    const sampler = await stepField.from({ address: PLACE, moment: MOMENT }, take);
    expect(sampler.ok).toBe(true);
    if (sampler.ok) {
      const val = sampler.value({ body: () => ({ radius: 6.371e6 }), point: { dir: [1, 0, 0], groundLevel: 26 } });
      expect(typeof val).toBe('string');
    }

    const baseFrame = childFrame(universeFrame('universe'), {
      id: LEAF_PLACE, kind: 'body', unitPc: PC_PER_KM / 1000, radius: 1,
    });
    const world = inwardWorld({ seed: 12, how: NONE, take, cause: () => 0, wake: () => {} });
    const level = world.levels({
      request: { debug: {} } as never,
      camera: defaultCamera(),
      bodies: null,
    }).inward!;
    const eye = {
      address: LEAF_PLACE, time: MOMENT, camera: defaultCamera(), frames: flightFrames(12),
      at: positionAt(baseFrame, [0, 0, 0.02]), sceneOffset: [0, 0, 0] as [number, number, number], focalPx: 800,
    };
    expect([...level.here({ address: LEAF_PLACE, frame: baseFrame } as never, eye)]).toEqual([]);
    await vi.waitFor(() => expect([...level.here({ address: LEAF_PLACE, frame: baseFrame } as never, eye)]).toHaveLength(1));
    const items = [...level.here({ address: LEAF_PLACE, frame: baseFrame } as never, eye)];
    const scene = new FlatScene();
    level.flat(items[0]!, eye, scene, 50, 1);
    expect(scene.marks.count).toBeGreaterThan(0);
    expect(world.about?.(items[0]!.address)).toBeDefined();

    expect(eyeForScale(1e-1, 'leaf').eye).toBe('camera');
    expect(eyeForScale(1e-5, 'leaf').eye).toBe('fluorescence');
    expect(eyeForScale(1e-7, 'leaf').eye).toBe('tem');
    expect(eyeForScale(1e-10, 'leaf').schematic).toBe(true);
  });

  it('draws the drop of a sea as water, by the answer of the inward face and not by the rock under it', async () => {
    const { openInward } = await import('../../../../../src/kinds/life/microscopic/inward/face');
    const plugs = mockUniversePlugs({ minerals: { quartz: 1 }, wet: 0.2 }), own = facesFor(plugs, { seed: 12, how: NONE })(inwardPlug as never);
    const asked: string[] = [];
    const sea = (async (face: string) => face === 'waters'
      ? succeeded({ of: async () => succeeded({ at: () => succeeded({ surfacePresent: true, bodyKind: 'sea' }) }) }) : own(face as never)) as Take;
    const inward = openInward(sea, { seed: 12, how: NONE });
    const here = await inward.of({ address: PLACE, moment: MOMENT });
    if (!here.ok) expect.fail(JSON.stringify(here.error));
    const drop = here.value.at({ direction: [1, 0, 0], cellM: 3e-10 });
    if (!drop.ok) expect.fail(JSON.stringify(drop.error));
    expect(drop.value).toMatchObject({ subject: 'water', stuffId: 'liquid water', formula: 'H2 O' });
    const liquid = resolveStuff('liquid water', PLACE);
    if (!liquid.ok) expect.fail(liquid.error.kind);
    // source: Del Grosso and Mader 1972, sound in pure water at 15 degrees goes 1466 m/s
    expect(Math.abs(liquid.value.sound.speedMps.value / 1466 - 1)).toBeLessThan(0.03);
    expect(resolveStuff('liquid methane', PLACE)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });

    const world = inwardWorld({ seed: 12, how: NONE, cause: () => 0, wake: () => {}, take: (async (face: string) => { asked.push(face); return succeeded(inward); }) as unknown as Take });
    const level = world.levels({ request: { debug: {} } as never, camera: defaultCamera(), bodies: null }).inward!, frame = childFrame(universeFrame('universe'), { id: PLACE, kind: 'body', unitPc: PC_PER_KM / 1000, radius: 1 });
    const eye = { address: PLACE, time: MOMENT, camera: defaultCamera(), frames: flightFrames(12), at: positionAt(frame, [0, 0, 0.02]), sceneOffset: [0, 0, 0] as [number, number, number], focalPx: 800 };
    const drawn = () => [...level.here({ address: PLACE, frame } as never, eye)] as unknown as { reading: { subject: string } }[];
    await vi.waitFor(() => expect(drawn()).toHaveLength(1));
    expect(asked).toEqual(['inward']);
    expect(drawn()[0]!.reading.subject).toBe('water');
  });

  it('opens on the ground under the eye and not in the middle of the world', () => {
    const radiusM = 6e6, side = 5, stepM = 0.1, bump = (x: number, y: number) => 0.03 * Math.sin(3 * x + y);
    const pointsM = Array.from({ length: side * side }, (_, n) => {
      const x = (n % side - 2) * stepM, y = (Math.floor(n / side) - 2) * stepM;
      return [x, y, radiusM + 120 + bump(x, y)] as [number, number, number];
    });
    const up = (x: number, y: number) => { const d = [x, y, radiusM + 120], l = Math.hypot(...d); return d.map(v => v / l) as [number, number, number]; };
    const foot = pointUnder({ pointsM }, up(0.13, -0.07));
    if (!foot) expect.fail('the eye stands over the tile');
    expect(foot[0]).toBeCloseTo(0.13, 6);
    expect(foot[1]).toBeCloseTo(-0.07, 6);
    expect(Math.abs(foot[2] - radiusM - 120 - bump(0.13, -0.07))).toBeLessThan(0.003);
    expect(pointUnder({ pointsM }, up(0.5, 0))).toBeUndefined();
    const eyeM = [0.02, 0.03, radiusM + 125] as [number, number, number], water = pointsM.map(([x, y]) => [x, y, radiusM + 124] as [number, number, number]);
    expect(anchorOf({ tile: { groundM: pointsM, pointsM: water } }, eyeM)![2]).toBeCloseTo(radiusM + 124, 3);
    expect(anchorOf({ tile: { groundM: pointsM, pointsM: water.map(([x, y]) => [x, y, radiusM + 110] as [number, number, number]) } }, eyeM)).toBeUndefined();
    expect(inwardPlug.world.under).toContainEqual({ level: 'waters' });
    expect(pointUnder({ pointsM }, [0, 0, -1])).toBeUndefined();
  });

  it('stands on a tile of the ground, which gives only its name, and asks nothing before the eye is within half a metre', () => {
    const radiusM = 6e6, asked: string[] = [], half = 2;
    const pointsM = [[-half, -half], [half, -half], [-half, half], [half, half]].map(([x, y]) => [x!, y!, radiusM] as [number, number, number]);
    const world = inwardWorld({ seed: 12, how: NONE, cause: () => 0, wake: () => {}, take: ((face: string) => { asked.push(face); return new Promise(() => {}); }) as unknown as Take });
    const level = world.levels({ request: { debug: {} } as never, camera: defaultCamera(), bodies: null }).inward!, frame = childFrame(universeFrame('universe'), { id: PLACE, kind: 'body', unitPc: PC_PER_KM / 1000, radius: radiusM });
    const standing = (heightM: number, tileLevel: number, distanceM = 0) => {
      const eye = { address: PLACE, time: MOMENT, camera: defaultCamera(), frames: flightFrames(12), at: positionAt(frame, [0.1, 0.1, radiusM + heightM]), sceneOffset: [0, 0, 0] as [number, number, number], focalPx: 800 };
      return [...level.here({ address: `A2/5/${tileLevel}/0/0`, pictureKey: `${PLACE}>ground 5/${tileLevel}/0/0`, frame, tile: { face: 5, level: tileLevel, i: 0, j: 0 }, patch: { distanceM, radiusM: half }, picturePage: () => ({ pointsM }) } as never, eye)];
    };
    for (let tileLevel = 0; tileLevel <= 13; tileLevel++) expect(standing(1.5, tileLevel)).toEqual([]);
    expect(standing(0.3, 13, 40)).toEqual([]);
    expect(asked).toEqual([]);
    expect(standing(0.3, 13)).toEqual([]);
    expect(asked).toEqual(['inward']);
  });

  it('produces valid ladders for all eleven physical subjects', () => {
    const subjects = [
      ['rock', 'quartz'],
      ['soil', 'silt'],
      ['water', 'liquid water'],
      ['leaf', 'oak leaf'],
      ['wood', 'green wood'],
      ['skin', 'animal tissue'],
      ['shell', 'calcite'],
      ['metal', 'steel'],
      ['ice', 'clear ice'],
      ['air', 'n2 ice'],
      ['alien', 'silicone gel'],
    ] as const;

    for (const [subject, stuffId] of subjects) {
      const stuff = resolveStuff(stuffId, PLACE);
      expect(stuff.ok, stuffId).toBe(true);
      if (!stuff.ok) continue;
      const profile = buildInwardProfile({
        address: `${PLACE}>thing ${subject}-0`,
        seed: 7,
        subject,
        stuffId,
        stuff: stuff.value,
        temperatureK: subject === 'ice' ? 240 : 293,
        microbesPerMl: subject === 'water' ? 1e5 : 0,
        cause: `subject ${subject}`,
      });
      const walk = walkLadder(profile, 0.05, 1e-14, MOMENT, 12);
      expect(walk.ok, subject).toBe(true);
      if (!walk.ok) continue;
      expect(walk.value.steps.length).toBe(12);
      expect(walk.value.steps[0]!.step).toBe('grain');
      expect(walk.value.steps[11]!.step).toBe('nucleus');
      expect(walk.value.conserved.maxShareDelta).toBeLessThan(1e-12);
    }
  });

  it('loads its plug card standalone without a build, has zero slop, and bounds cost per step', async () => {
    const { transform } = await import('esbuild');
    const { slopPlaces } = await import('../../../../../tools/checks/slop/index.mjs');
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const root = process.cwd();
    const mine = [
      'src/kinds/life/microscopic/gives.ts',
      'src/kinds/life/microscopic/plug.ts',
      'src/kinds/life/microscopic/inward/address.ts',
      'src/kinds/life/microscopic/inward/physics.ts',
      'src/kinds/life/microscopic/inward/chemistry.ts',
      'src/kinds/life/microscopic/inward/ladder.ts',
      'src/kinds/life/microscopic/inward/face.ts',
      'src/kinds/life/microscopic/inward/world.ts',
      'src/kinds/life/microscopic/inward/fields.ts',
      'src/kinds/life/microscopic/inward/verb.ts',
    ];
    for (const file of mine) {
      const text = readFileSync(join(root, file), 'utf8');
      expect(slopPlaces(file, text, new Set()), file).toEqual([]);
    }
    const plugSource = readFileSync(join(root, 'src/kinds/life/microscopic/plug.ts'), 'utf8');
    const { code } = await transform(plugSource, { loader: 'ts', format: 'esm', sourcefile: 'plug.ts' });
    const loaded = (await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'))).default as Plug;
    expect(loaded.id).toBe('inward');
    expect(loaded.verbs?.[0]?.name).toBe('inward');

    const stuff = resolveStuff('oak leaf', LEAF_PLACE);
    expect(stuff.ok).toBe(true);
    if (stuff.ok) {
      const profile = buildInwardProfile({
        address: LEAF_PLACE, seed: 42, subject: 'leaf', stuffId: 'oak leaf', stuff: stuff.value,
        temperatureK: 293, cause: 'cost check',
      });
      const walk = walkLadder(profile, 0.1, 1.7e-14, MOMENT);
      expect(walk.ok).toBe(true);
      if (walk.ok) {
        expect(walk.value.steps.length).toBeGreaterThan(20);
        expect(walk.value.steps.length).toBeLessThanOrEqual(256);
        for (const s of walk.value.steps) {
          expect(s.shares.length).toBeLessThanOrEqual(27);
        }
      }
    }
  });
});
