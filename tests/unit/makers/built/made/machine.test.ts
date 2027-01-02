import { expect, it } from 'vitest';
import { stuffById } from '../../../../../src/core/physics/matter/substances/face';
import { failed, succeeded } from '../../../../../src/core/result';
import machines from '../../../../../src/makers/built/made/plug';
import type { MachineJob, MachinePlacement } from '../../../../../src/makers/built/made/gives';
import { runMachine } from '../../../../../src/makers/life/alien/machines/run';
import { openInstalledMachines } from '../../../../../src/engine/render/settlements/machine';
import { PC_PER_KM, childFrame, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { makeTestEye, sampleLevels } from '../../../engine/render/level/sample';
import { wave } from '../../../../../src/makers/life/alien/machines/clock';
import type { FaceName, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { NONE } from '../../../../../src/universe/common';
import { SECOND, YEAR_STEPS } from '../../../../../src/universe/time/clock';

const universe = { seed: 101, how: { ...NONE, peoples: 1 } };
const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'AC2', thing: 'drill' });
const birth = 4_000_000_000n * YEAR_STEPS;
const job: MachineJob = {
  need: 'mine', design: 'five-foot-drill', built: birth, state: 'used', condition: 0.9, gravityMS2: 8,
  densityKgM3: 1.1, flowMS: 2, craftLevel: 2,
  hand: { arms: 5, digits: 3, breadthM: 0.33, gripM: 0.12, heightM: 1.7, forceN: 300, massKg: 90, reachM: 1 },
  materials: { iron: 'iron', polished: 'iron', basalt: 'basalt', rubber: 'grey rubber', copper: 'copper', flint: 'flint' },
  inputW: 300, usefulW: 220,
};
const substances = { stuff: ({ id }: { id: string }) => {
  const found = stuffById(id);
  return found.ok ? found : failed({ kind: 'part-not-in-yet', what: id });
} };

it('rotates at a quarter cycle even at a date when converting to float seconds would lose the step', () => {
  const movement = { wave: 'sway', per: 4 } as const;
  expect(wave(movement, birth)).toBeCloseTo(0, 12);
  expect(wave(movement, birth + SECOND)).toBeCloseTo(1, 12);
  expect(wave(movement, birth + 2n * SECOND)).toBeCloseTo(0, 12);
});

it('uses the commissioned hand, supplied densities and the clock in a seeded drill', () => {
  const read = (moment: bigint, brief = job) => runMachine(universe.seed, { address, moment }, brief, substances);
  const first = read(birth), second = read(birth + SECOND);
  expect(first).toMatchObject({ ok: true, value: { design: 'five-foot-drill', powerW: 300, workW: 220, heatW: 80 } });
  const repeated = read(birth + SECOND);
  const plain = (answer: typeof first) => answer.ok ? { ...answer.value, at: undefined } : answer;
  expect(plain(second)).toEqual(plain(repeated));
  if (!first.ok || !second.ok) return;
  expect(first.value.massKg).toBeGreaterThan(0);
  expect(second.value.parts.spin).not.toEqual(first.value.parts.spin);
  expect(second.value.sound).not.toEqual(first.value.sound);
  const spot = { direction: [0, 0, 1] as [number, number, number], cellM: 0.04 };
  const picture = second.value.at(spot);
  const coarse = second.value.at({ ...spot, cellM: 100 });
  expect(picture.ok && coarse.ok && picture.value.meshes.reduce((sum, mesh) => sum + mesh.triangles, 0))
    .toBeGreaterThan(coarse.ok ? coarse.value.meshes.reduce((sum, mesh) => sum + mesh.triangles, 0) : Infinity);
  const differentHand = read(birth, { ...job, hand: { ...job.hand, breadthM: 0.5 } });
  expect(differentHand.ok && differentHand.value.massKg).not.toEqual(first.value.massKg);
  const copper = read(birth, { ...job, materials: { ...job.materials, polished: 'copper' } });
  expect(copper.ok && copper.value.massKg).toBeGreaterThan(first.value.massKg);
});

it('puts a broken drill at rest and refuses work in excess of input', () => {
  const asked = { address, moment: birth + SECOND };
  expect(runMachine(universe.seed, asked, { ...job, usefulW: 301 }, substances))
    .toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(runMachine(universe.seed, asked, { ...job, state: 'broken', inputW: 0, usefulW: 0 }, substances))
    .toMatchObject({ ok: true, value: { powerW: 0, workW: 0, heatW: 0, sound: [] } });
  expect(runMachine(universe.seed, { address, moment: birth - SECOND }, job, substances))
    .toMatchObject({ ok: false, error: { kind: 'nothing-there' } });
});

it('reads the commissioned machine through its bare verb and passes a missing provider on', async () => {
  const take = (async (name: FaceName) => name === 'substances' ? succeeded({ of: async () => succeeded(substances) })
    : failed({ kind: 'not-in-yet', face: name, asker: 'fixture' })) as Take;
  const face = await machines.gives.machines.open(take, universe);
  const withMachines = (async (name: FaceName) => name === 'machines' ? succeeded(face) : take(name)) as Take;
  const ask = { ...universe, address, moment: birth + SECOND, args: [], take: withMachines,
    flags: { brief: JSON.stringify({ ...job, built: String(job.built) }) } };
  expect(await machines.verbs[0]!.answer(ask)).toMatchObject({ ok: true, value: { design: 'five-foot-drill', heatW: 80 } });
  expect(await machines.verbs[0]!.answer({ ...ask, take })).toMatchObject({ ok: false, error: { kind: 'not-in-yet' } });
  expect(await machines.verbs[0]!.answer({ ...ask, flags: { brief: '}' } })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

it('builds the jobs the site provider samples and leaves missing placement visible', async () => {
  const placement: MachinePlacement = { centreDir: [0, 0, 1], radiusM: 6_371_000,
    frame: { originM: [0, 0, 0], along: [1, 0] }, spanM: 2.2 };
  const site = { address, job, placement };
  const take = (async (name: FaceName) => {
    if (name === 'substances') return succeeded({ of: async () => succeeded(substances) });
    if (name === 'machine-sites') return succeeded({ of: async () => succeeded({
      one: () => succeeded(site), near: () => succeeded([site]),
    }) });
    return failed({ kind: 'not-in-yet', face: name, asker: 'fixture' });
  }) as Take;
  const reader = await machines.gives.machines.open(take, universe);
  const opened = await reader.of({ address, moment: birth + SECOND });
  expect(opened.ok).toBe(true);
  if (!opened.ok) return;
  expect(opened.value.near({ direction: [0, 0, 1], cellM: 1 }, 10, 1))
    .toMatchObject({ ok: true, value: [{ address, machine: { design: job.design, workW: job.usefulW, placement } }] });
  const missing = await machines.gives.machines.open((async (name: FaceName) => name === 'machine-sites'
    ? failed({ kind: 'not-in-yet', face: name, asker: 'fixture' }) : take(name)) as Take, universe);
  const unplaced = await missing.of({ address, moment: birth + SECOND });
  expect(unplaced.ok && unplaced.value.one(address)).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'machine-sites' } });
});

it('hangs a fitted machine beneath the building that holds it', async () => {
  const time = birth + SECOND, machineAddress = address + '/machine';
  const made = runMachine(universe.seed, { address: machineAddress, moment: time }, job, substances);
  if (!made.ok) throw new Error(made.error.kind);
  const radiusM = 6_371_000;
  const placement: MachinePlacement = { centreDir: [0, 0, 1], radiusM,
    frame: { originM: [0, 0, 0], along: [1, 0] }, spanM: 2.2 };
  const take = (async () => succeeded({ of: async () => succeeded({
    one: (key: string) => key === machineAddress ? succeeded({ ...made.value, placement }) :
      failed({ kind: 'nothing-there', address: key, what: 'machine' }),
  }) })) as Take;
  let wake!: () => void;
  const ready = new Promise<void>(resolve => { wake = resolve; });
  const opened = await openInstalledMachines({ ...universe, take, wake, cause: () => 0 });
  const bodyFrame = childFrame(universeFrame(), { id: address, kind: 'body', unitPc: PC_PER_KM / 1000 });
  const parent = { address, context: { bodyFrame }, plot: { use: 'work-factory' } };
  const world = { roots: ['plot'], levels: {
    ...opened.levels({} as Parameters<typeof opened.levels>[0]),
    plot: { here: () => [parent], size: () => ({ distanceM: 10, radiusM: 2, errorM: 0 }),
      attached: () => opened.roots, children: () => [], flat: () => {} },
  } };
  const eye = makeTestEye(bodyFrame, [0, 0, radiusM + 10], time);
  expect(sampleLevels(world, eye, 2).reading.choices.map(choice => choice.address)).toEqual([address]);
  await ready;
  const drawn = sampleLevels(world, eye, 2);
  expect(drawn.reading.choices.map(choice => choice.address)).toEqual([machineAddress, address]);
  expect(drawn.scene.patches.count).toBeGreaterThan(0);
});
