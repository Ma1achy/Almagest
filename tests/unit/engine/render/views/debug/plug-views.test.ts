import { describe, expect, it, vi } from 'vitest';
import { plugViewNeeds } from '../../../../../../src/app/views/cards.dev';
import { childFrame, convert, PC_PER_KM, positionAt, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../../src/core/result';
import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import type { BareRequest } from '../../../../../../src/engine/render/frame/choice';
import { ask, choose, make } from '../../../../../../src/engine/render/level/choice';
import { bodyFrameOf, eyeSpotOnBody } from '../../../../../../src/engine/render/level/eye-spot';
import type { WorldHost } from '../../../../../../src/engine/render/level/open-world';
import type { World } from '../../../../../../src/engine/render/level/world';
import { attachMemoryReader } from '../../../../../../src/engine/render/memory/inspect';
import memoryPlug from '../../../../../../src/engine/render/memory/plug';
import interstellarPlug from '../../../../../../src/engine/render/volume/plug';
import { plugViewForm } from '../../../../../../src/engine/render/views/view-forms.dev';
import { systemFrames, type BodyScene } from '../../../../../../src/engine/simulate/worlds/scene';
import { SECOND } from '../../../../../../src/universe/time/clock';
import { emptyReading, makeTestEye } from '../../level/sample';
import { BareLook } from '../../../../../../src/session/views/index.dev';
import { guideView } from '../../../../../../src/guide/views/discoveries.dev';
import doorsPlug from '../../../../../../src/names/picture/plug';
import { doorsMarksView } from '../../../../../../src/names/picture/doors/view.dev';
import { observingSkyView } from '../../../../../../src/observe/sky/view.dev';
import { OpenWorlds } from '../../../../../../src/session/plug/worlds';
import { savingMarksView } from '../../../../../../src/session/saving/views/marks.dev';
import { reefWorld } from '../../../../../../src/session/things/reef';
import reefPlug from '../../../../../../src/makers/life/reef/plug';
import { askBare } from '../../../../../../src/ui/agent/serve.dev';
import { mineralsView } from '../../../../../../src/session/world-fields/minerals/view.dev';
import type { Faces } from '../../../../../../src/universe/address/faces';
import { commonIn } from '../../../../../../src/universe/common';

const TEST_FONT = { '?': '###/#.#/###' };

function makeRequest(
  system: string,
  address = '10/0/0/0/0>11/0/0/0/1>A1',
  extra: Partial<BareRequest> = {},
  flyPos: [number, number, number] = [0, -10, 0],
): BareRequest {
  const root = universeFrame();
  const body = childFrame(root, { id: address, kind: 'body', unitPc: 1e-6 });
  const ground = childFrame(body, { id: address + '/ground', kind: 'body', unitPc: 1e-6 });
  return {
    camera: { mode: 'fly', flyPos, width: 640, height: 480, fovYDeg: 55 } as unknown as BareRequest['camera'],
    frames: { scene: ground, known: [body, ground] } as unknown as BareRequest['frames'],
    address,
    time: 0n,
    debug: { system },
    ...extra,
  } as BareRequest;
}

function makeHost(faces: Partial<Faces>): WorldHost {
  return {
    seed: 1,
    how: commonIn({}),
    take: (async name => {
      const face = faces[name];
      return face ? succeeded(face) : failed({ kind: 'not-in-yet', face: String(name), asker: 'test' });
    }) as WorldHost['take'],
    cause: () => 0,
    wake: () => {},
  };
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
}

function collectText(scene: FlatScene) {
  const lines: { text: string; colour: number }[] = [];
  const original = scene.text.bind(scene);
  vi.spyOn(scene, 'text').mockImplementation((frame, p, text, colour, x, y, dot) => {
    lines.push({ text, colour });
    original(frame, p, text, colour, x, y, dot);
  });
  return lines;
}

describe('previously inert plug views draw live data', () => {
  it('draws gpu-memory/owners and gpu-memory/leaks on the page side from live chip memory', () => {
    expect('world' in memoryPlug).toBe(false);
    const ownersCard = memoryPlug.views.find(view => view.id === 'owners')!;
    const leaksCard = memoryPlug.views.find(view => view.id === 'leaks')!;
    expect(plugViewForm('gpu-memory', ownersCard)?.panel).toBe('chip-owners');
    expect(plugViewForm('gpu-memory', leaksCard)?.panel).toBe('chip-leaks');

    const makeSession = (system: string) => ({
      flat: { numbers: {}, host: { stats: {}, picture: { showPart: () => {} } } },
      debug: { system },
      obs: {},
      viewing: {},
      clock: { now: 0n },
      gpu: {},
      wantsFrame: () => false,
      markDirty: () => {},
    });

    attachMemoryReader(undefined);
    const fallbackLook = new BareLook(makeSession('gpu-memory/owners') as never);
    fallbackLook.frame(1000);
    const [fallbackReading] = fallbackLook.readings();
    expect(fallbackReading?.panel?.note).toContain('No live chip store attached yet');
    expect(fallbackReading?.panel?.rows.length).toBeGreaterThan(0);

    attachMemoryReader({ snapshot: () => ({
      totalBytes: 2 * 1024 * 1024,
      budgetBytes: 64 * 1024 * 1024,
      utilisationShare: 2 / 64,
      entries: 4,
      pinnedBytes: 512 * 1024,
      evictions: 1,
      dedupHits: 2,
      peakBytes: 3 * 1024 * 1024,
      owners: [{ owner: 'ground-tiles', bytes: 2 * 1024 * 1024, entries: 4, pinnedBytes: 512 * 1024, growthFrames: 0 }],
      stuck: [{ reason: 'stale-pin', owner: 'ground-tiles', bytes: 512 * 1024, ageFrames: 90, key: 'tile-0' }],
    }) as never });
    try {
      const ownersLook = new BareLook(makeSession('gpu-memory/owners') as never);
      ownersLook.frame(1000);
      const [ownersReading] = ownersLook.readings();
      expect(ownersReading?.panel?.rows.some(row => row.label === 'ground-tiles' && row.value === 2 * 1024 * 1024)).toBe(true);

      const leaksLook = new BareLook(makeSession('gpu-memory/leaks') as never);
      leaksLook.frame(1000);
      const [leaksReading] = leaksLook.readings();
      expect(leaksReading?.panel?.rows.some(row => row.label.includes('stale-pin') && row.label.includes('ground-tiles'))).toBe(true);
    } finally {
      attachMemoryReader(undefined);
    }
  });

  it('draws doors/marks grid lines, alpha-block ticks and summary text matching its card', () => {
    const card = doorsPlug.views.find(view => view.id === 'marks')!;
    expect(card.sentence.toLowerCase()).not.toContain('printed code');
    expect(String(card.scale).toLowerCase()).not.toContain('amber');
    expect(String(card.scale).toLowerCase()).toContain('blue');
    expect(String(card.scale).toLowerCase()).toContain('green');

    const world = doorsMarksView();
    const out = new FlatScene(TEST_FONT);
    const lines = collectText(out);
    world.drawView!(out, 'marks', makeRequest('doors/marks'));
    expect(out.lines.count).toBeGreaterThan(0);
    expect(out.letters.count).toBeGreaterThan(0);
    expect(lines.some(line => line.text.includes('Door marks'))).toBe(true);
  });

  it('draws saving/marks pins and summary text when marks were sent before the view opened', async () => {
    const address = '10/0/0/0/0>11/0/0/0/1>A1';
    const plug = {
      id: 'saving',
      name: 'Saves and changes',
      ticket: 'saves',
      world: { when: {}, open: async (host: WorldHost) => savingMarksView(host) },
    };
    const worlds = new OpenWorlds({}, {
      plugs: [plug],
      universe: { seed: 1, how: commonIn({}) },
      host: () => makeHost({}),
    });

    const markOne = { frame: address, position: [1, 2, 3] as [number, number, number], scope: 'body' as const };
    const markTwo = { frame: address, position: [4, 5, 6] as [number, number, number], scope: 'ground' as const };

    worlds.begin(makeRequest('', address, { debug: {} as BareRequest['debug'], changeMarks: [markOne] }));
    const openRequest = makeRequest('saving/marks', address);
    worlds.begin(openRequest);
    await flush();
    worlds.begin(openRequest);
    await flush();
    const out = new FlatScene(TEST_FONT);
    const lines = collectText(out);
    worlds.draw(out, openRequest);
    expect(out.marks.count).toBe(1);
    expect(out.letters.count).toBeGreaterThan(0);
    expect(lines.some(line => line.text.includes('Saved changes'))).toBe(true);

    worlds.begin(makeRequest('', address, { debug: {} as BareRequest['debug'], changeMarks: [markOne, markTwo] }));
    worlds.begin(openRequest);
    await flush();
    const outAgain = new FlatScene(TEST_FONT);
    worlds.draw(outAgain, openRequest);
    expect(outAgain.marks.count).toBe(2);
  });

  it('draws minerals/iron, minerals/ores and minerals/rock from the minerals face', async () => {
    const fakeMinerals = {
      bodyId: 'A1',
      radiusM: 6.37e6,
      profile: { regime: 'wet-world' },
      at: () => succeeded({
        rock: 'Basalt',
        rockId: 'basalt',
        elements: { Fe: 0.14 },
        ores: { primaryKind: 'iron-oxide', gradeShare: 0.22, deposits: [{ kind: 'iron-oxide', mineral: 'haematite', gradeShare: 0.22, why: 'ridge' }] },
        properties: { densityKgM3: 2950, mohs: 6.0 },
      }),
    };
    const world = mineralsView(makeHost({ minerals: { of: async () => succeeded(fakeMinerals as never) } }));
    for (const view of ['iron', 'ores', 'rock'] as const) {
      const request = makeRequest(`minerals/${view}`);
      world.begin!(request);
      await flush();
      const out = new FlatScene(TEST_FONT);
      const lines = collectText(out);
      world.drawView!(out, view, request);
      expect(out.marks.count, view).toBeGreaterThan(0);
      expect(out.letters.count, view).toBeGreaterThan(0);
      expect(lines.length, view).toBeGreaterThan(1);
    }

    let callIndex = 0;
    const partialMinerals = {
      ...fakeMinerals,
      at: () => {
        callIndex++;
        if (callIndex % 3 === 0) return failed({ kind: 'outside-law' as const, law: 'minerals', says: 'missing crust layer' });
        return fakeMinerals.at();
      },
    };
    const partialWorld = mineralsView(makeHost({ minerals: { of: async () => succeeded(partialMinerals as never) } }));
    const partialRequest = makeRequest('minerals/iron');
    partialWorld.begin!(partialRequest);
    await flush();
    const partialOut = new FlatScene(TEST_FONT);
    const partialLines = collectText(partialOut);
    partialWorld.drawView!(partialOut, 'iron', partialRequest);
    expect(partialWorld.faults?.some(line => line.includes('missing crust layer'))).toBe(true);
    expect(partialLines.some(line => line.text.includes('failed'))).toBe(true);
  });

  it('draws field-guide/discoveries in gold for photographed entries without leaking hidden titles', async () => {
    const fakeGuide = {
      entries: () => [
        { id: 'known-star', layer: 'system', title: 'Red dwarf', found: true },
        { id: 'secret-world', layer: 'world', title: 'Hidden Secret Title', found: false, group: 'rocky worlds', hint: 'look closer' },
      ],
    };
    const world = guideView(makeHost({ guide: { of: async () => succeeded(fakeGuide as never) } }));
    const request = makeRequest('field-guide/discoveries');
    world.begin!(request);
    await flush();
    const out = new FlatScene(TEST_FONT);
    const lines = collectText(out);
    world.drawView!(out, 'discoveries', request);
    expect(out.letters.count).toBeGreaterThan(0);
    expect(lines.some(line => line.text.includes('Red dwarf') && line.colour === 0xff40d4ff)).toBe(true);
    expect(lines.some(line => line.text.includes('Hidden Secret Title'))).toBe(false);
    expect(lines.some(line => line.text.includes('look closer'))).toBe(true);
  });

  it('draws instruments/observing-sky at the spot under the eye and draws nothing when no spot exists', async () => {
    const seenSpots: { direction: readonly number[] }[] = [];
    const fakeWeather = {
      at: (spot: { direction: readonly number[] }) => {
        seenSpots.push(spot);
        return succeeded({
          altitudeM: 2200,
          temperatureK: 280,
          pressurePa: 78000,
          wind: { speed10mMS: 3.5, speedMS: 4.0, gustMS: [0.5, 0, 0] },
          lift: { capeJKg: 40 },
          sky: {
            cloudCoverTotal: 0.1,
            precipitation: { kind: 'none', groundRateMmH: 0 },
            sheets: [],
            fog: { intensity: 0, extinctionPerKm: 0, depthM: 0 },
            dust: { opticalDepth: 0.03 },
          },
          solarElevationDeg: -22,
          reasons: [],
        });
      },
    };
    const world = observingSkyView(makeHost({ weather: { of: async () => succeeded(fakeWeather as never) } }));
    const request = makeRequest('instruments/observing-sky', '10/0/0/0/0>11/0/0/0/1>A1', {}, [0, -10, 0]);
    world.begin!(request);
    await flush();
    const out = new FlatScene(TEST_FONT);
    const lines = collectText(out);
    world.drawView!(out, 'observing-sky', request);
    expect(seenSpots.at(-1)?.direction).toEqual([0, -1, 0]);
    expect(out.letters.count).toBeGreaterThan(0);
    expect(lines.some(line => line.text.includes('mag/arcsec2'))).toBe(true);
    expect(lines.some(line => line.text.includes('arcsec'))).toBe(true);

    const noBodyRequest = {
      ...request,
      address: '10/0/0/0/0',
      frames: { scene: universeFrame(), known: [universeFrame()] },
    } as unknown as BareRequest;
    world.begin!(noBodyRequest);
    const outEmpty = new FlatScene(TEST_FONT);
    world.drawView!(outEmpty, 'observing-sky', noBodyRequest);
    expect(outEmpty.letters.count).toBe(0);
    expect(outEmpty.patches.count).toBe(0);
    expect(world.faults?.some(line => line.includes('no surface spot'))).toBe(true);
  });

  it('draws reef/* at the spot under the eye and draws nothing when no spot exists', async () => {
    const seenSpots: { direction: readonly number[] }[] = [];
    const fakeWaters = {
      at: (spot: { direction: readonly number[] }) => {
        seenSpots.push(spot);
        return succeeded({
          surfacePresent: true,
          bodyKind: 'sea',
          liquid: 'water',
          depthM: 8,
          bedHeightM: -8,
          warmthK: 300,
          clearnessM: 22,
          iceCoverShare: 0,
          flowEastMS: 0.2,
          flowNorthMS: 0.1,
          flowSpeedMS: 0.22,
          wave: { significantHeightM: 0.6, peakPeriodS: 7, directionNorth: 0, directionEast: 1, breakingShare: 0.05 },
          column: {
            warmthK: 300,
            saltGKg: 35,
            calciteSaturation: 0.9,
            oxygenShare: 0.9,
            zone: 'photic-shallow',
            wildZone: 'sunlit-shelf',
            habitability: { habitable: true, reason: '' },
            vent: { active: false, strength: 0, fluidWarmthK: 300 },
            optics: { minAttenuationPerM: 0.06, surfaceShare: 0.55, totalVisibleWm2: 240, bestWavelengthNm: 490 },
          },
        });
      },
    };
    const world = reefWorld(makeHost({ waters: { of: async () => succeeded(fakeWaters as never) } }));
    for (const view of ['cover', 'bleaching', 'zones', 'fluorescence'] as const) {
      const request = makeRequest(`reef/${view}`, '10/0/0/0/0>11/0/0/0/1>A1', {}, [0, -10, 0]);
      world.begin!(request);
      await flush();
      const out = new FlatScene(TEST_FONT);
      const lines = collectText(out);
      world.drawView!(out, view, request);
      expect(seenSpots.at(-1)?.direction).toEqual([0, -1, 0]);
      expect(out.letters.count, view).toBeGreaterThan(0);
      expect(lines.length, view).toBeGreaterThan(1);
    }

    const noBodyRequest = {
      ...makeRequest('reef/cover'),
      address: '10/0/0/0/0',
      frames: { scene: universeFrame(), known: [universeFrame()] },
    } as unknown as BareRequest;
    world.begin!(noBodyRequest);
    const outEmpty = new FlatScene(TEST_FONT);
    world.drawView!(outEmpty, 'cover', noBodyRequest);
    expect(outEmpty.letters.count).toBe(0);
    expect(outEmpty.marks.count).toBe(0);
    expect(world.faults?.some(line => line.includes('no ocean spot'))).toBe(true);
  });

  it('accepts views whose parent level was reached in choose() and refuses views whose parent was never reached', async () => {
    const runChoice = (world: World) => {
      const eye = { ...makeTestEye(universeFrame(), [0, 0, 0], 0n), focalPx: 100 };
      const reading = emptyReading(eye);
      const roots = ask(world, reading, { address: 'root' }, world.roots);
      const chosen = choose(world, reading, roots, { errorPx: 1, budget: 64 });
      make(world, reading, chosen, new FlatScene(TEST_FONT));
      return reading;
    };

    const galaxyOpenedIntoStars: World = {
      roots: ['galaxies'],
      levels: {
        galaxies: {
          here: () => [{ address: '10/0/0/0/0' }],
          size: () => ({ distanceM: 10, radiusM: 20, errorM: 5 }),
          children: () => ['stars'],
          flat: () => {},
        },
        stars: {
          here: parent => [{ address: `${parent.address}>s1` }, { address: `${parent.address}>s2` }],
          size: () => ({ distanceM: 10, radiusM: 1, errorM: 0 }),
          children: () => [],
          flat: () => {},
        },
      },
    };
    const galaxyReading = runChoice(galaxyOpenedIntoStars);
    expect(galaxyReading.chosen).toEqual({ stars: 2 });
    expect(galaxyReading.reached).toEqual({ galaxies: 1, stars: 2 });
    const interstellarCard = { ...interstellarPlug.views[0]!, id: 'interstellar/light', system: interstellarPlug };
    const reefCard = { ...reefPlug.views[0]!, id: 'reef/cover', system: reefPlug };
    expect(plugViewNeeds(interstellarCard, galaxyReading)).toBeUndefined();
    expect(plugViewNeeds(reefCard, galaxyReading)).toContain('ground');

    const galaxyDownToGround: World = {
      roots: ['galaxies'],
      levels: {
        galaxies: {
          here: () => [{ address: '10/0/0/0/0' }],
          size: () => ({ distanceM: 10, radiusM: 20, errorM: 5 }),
          children: () => ['stars'],
          flat: () => {},
        },
        stars: {
          here: parent => [{ address: `${parent.address}>s1` }],
          size: () => ({ distanceM: 10, radiusM: 10, errorM: 5 }),
          children: () => ['systems'],
          flat: () => {},
        },
        systems: {
          here: parent => [{ address: `${parent.address}>A1` }],
          size: () => ({ distanceM: 10, radiusM: 5, errorM: 5 }),
          children: () => ['ground'],
          flat: () => {},
        },
        ground: {
          here: parent => [{ address: `${parent.address}>g0` }, { address: `${parent.address}>g1` }],
          size: () => ({ distanceM: 10, radiusM: 1, errorM: 0 }),
          children: () => [],
          flat: () => {},
        },
      },
    };
    const groundReading = runChoice(galaxyDownToGround);
    expect(groundReading.chosen).toEqual({ ground: 2 });
    expect(groundReading.reached).toEqual({ galaxies: 1, stars: 1, systems: 1, ground: 2 });
    expect(plugViewNeeds(reefCard, groundReading)).toBeUndefined();

    const makeSession = (reading: typeof galaxyReading) => ({
      debug: {} as Record<string, unknown>,
      obs: { universeSeed: 1 },
      viewing: {},
      camera: { width: 320, height: 240, mode: 'orbit', panGal: [0, 0, 0] },
      clock: { now: 0n, seconds: 0 },
      held: false,
      changed: false,
      uncapped: false,
      gpu: { faults: {}, adapter: { info: { vendor: 'twin' } } },
      flat: {
        waiting: false,
        choosing: false,
        adapting: false,
        numbers: { late: 0, lightRounds: 0, lightLooksOwed: 0, error: '' },
        host: { stats: { frame: 1 }, light: { gain: 1 } },
        answer: { reading },
      },
      faces: async () => ({ cards: [], take: () => async () => failed({ kind: 'not-in-yet', face: 'facts', asker: 'test' }) }),
      markDirty: () => {},
    });

    const inGalaxy = makeSession(galaxyReading);
    const taken = await askBare(inGalaxy as never, ['view', 'interstellar/light'], undefined, { turn: async () => {} });
    expect(taken.value).toMatchObject({ after: 'interstellar/light', changed: true });
    expect(inGalaxy.debug.system).toBe('interstellar/light');

    await expect(askBare(inGalaxy as never, ['view', 'reef/cover'], undefined, { turn: async () => {} })).rejects.toThrow(/needs ground in view/);
    expect(inGalaxy.debug.system).toBe('interstellar/light');

    const onGround = makeSession(groundReading);
    const takenDeep = await askBare(onGround as never, ['view', 'interstellar/light'], undefined, { turn: async () => {} });
    expect(takenDeep.value).toMatchObject({ after: 'interstellar/light', changed: true });
    const accepted = await askBare(onGround as never, ['view', 'reef/cover'], undefined, { turn: async () => {} });
    expect(accepted.value).toMatchObject({ after: 'reef/cover', changed: true });
    expect(onGround.debug.system).toBe('reef/cover');
    expect(interstellarPlug.world.under).toEqual(['galaxies']);
    expect(reefPlug.world.under).toEqual(['ground']);
  });

  it('refuses an unturned body frame when /ground is missing and rotates the eye spot with a turned planet', async () => {
    const root = universeFrame();
    const systemFrame = childFrame(root, { id: '10/0/0/0/0>11/0/0/0/1', kind: 'system', unitPc: PC_PER_KM / 1e3 });
    const scene: BodyScene = {
      frame: systemFrame,
      detailed: 2,
      time: 21600n * SECOND,
      spheres: [{
        id: 'A1',
        position: [0, 0, 0],
        radiusM: 6.37e6,
        temperatureK: 0,
        albedo: 0.3,
        spin: { pole: [0, 0, 1], periodS: 86400 },
      }],
    };
    const { known, solid } = systemFrames(scene);
    const unturned = solid[0]!.frame;
    const turnedGround = solid[0]!.ground;
    const address = '10/0/0/0/0>11/0/0/0/1>A1';
    const eyeInUnturned = positionAt(unturned, [0, -1e7, 0]);
    const expectedOffset = convert(eyeInUnturned, turnedGround).offset;
    const expectedLen = Math.hypot(...expectedOffset);
    const expectedDir = expectedOffset.map(component => component / expectedLen);

    const turnedRequest = {
      camera: { mode: 'fly', flyPos: [0, -1e7, 0], width: 640, height: 480, fovYDeg: 55 },
      frames: { scene: unturned, known },
      address,
      time: scene.time,
      debug: { system: 'instruments/observing-sky' },
    } as unknown as BareRequest;

    const unturnedOnlyRequest = {
      ...turnedRequest,
      frames: { scene: unturned, known: [systemFrame, unturned] },
    } as unknown as BareRequest;

    const seenSpots: { direction: readonly number[] }[] = [];
    const fakeWeather = {
      at: (spot: { direction: readonly number[] }) => {
        seenSpots.push(spot);
        return succeeded({
          altitudeM: 0,
          temperatureK: 280,
          pressurePa: 101325,
          wind: { speed10mMS: 2, speedMS: 2, gustMS: [0, 0, 0] },
          lift: { capeJKg: 10 },
          sky: {
            cloudCoverTotal: 0,
            precipitation: { kind: 'none', groundRateMmH: 0 },
            sheets: [],
            fog: { intensity: 0, extinctionPerKm: 0, depthM: 0 },
            dust: { opticalDepth: 0.02 },
          },
          solarElevationDeg: -20,
          reasons: [],
        });
      },
    };
    const world = observingSkyView(makeHost({ weather: { of: async () => succeeded(fakeWeather as never) } }));

    const frameFault = bodyFrameOf([systemFrame, unturned], address);
    expect(frameFault.ok).toBe(false);
    if (!frameFault.ok) {
      expect(frameFault.error.kind).toBe('no-ground-frame');
      expect(frameFault.error.hasUnturnedFrame).toBe(true);
    }
    const spotFault = eyeSpotOnBody(unturnedOnlyRequest, address);
    expect(spotFault.ok).toBe(false);
    if (!spotFault.ok) expect(spotFault.error.kind).toBe('no-ground-frame');

    const turnedSpot = eyeSpotOnBody(turnedRequest, address);
    expect(turnedSpot.ok).toBe(true);
    if (turnedSpot.ok) {
      expect(turnedSpot.value.frame.id).toBe(turnedGround.id);
      expect(turnedSpot.value.direction[0]).toBeCloseTo(expectedDir[0]!, 5);
      expect(turnedSpot.value.direction[1]).toBeCloseTo(expectedDir[1]!, 5);
      expect(turnedSpot.value.direction[2]).toBeCloseTo(expectedDir[2]!, 5);
    }

    world.begin!(unturnedOnlyRequest);
    await flush();
    const refusedOut = new FlatScene(TEST_FONT);
    world.drawView!(refusedOut, 'observing-sky', unturnedOnlyRequest);
    expect(refusedOut.letters.count).toBe(0);
    expect(seenSpots).toEqual([]);
    expect(world.faults?.some(line => line.includes('/ground'))).toBe(true);

    world.begin!(turnedRequest);
    await flush();
    const turnedOut = new FlatScene(TEST_FONT);
    world.drawView!(turnedOut, 'observing-sky', turnedRequest);
    expect(turnedOut.letters.count).toBeGreaterThan(0);
    expect(seenSpots.at(-1)?.direction[0]).toBeCloseTo(expectedDir[0]!, 5);
    expect(seenSpots.at(-1)?.direction[1]).toBeCloseTo(expectedDir[1]!, 5);
    expect(seenSpots.at(-1)?.direction[2]).toBeCloseTo(expectedDir[2]!, 5);
    expect(Math.abs(seenSpots.at(-1)!.direction[0]!)).toBeGreaterThan(0.99);
  });
});
