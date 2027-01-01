import deepFieldPlug from '../../../../../src/session/deep-field/plug';
import { describe, it, expect } from 'vitest';
import { SOLAR_SYSTEM_PRESETS, solveInside, insideAtDepth, insideAt } from '../../../../../src/makers/cosmos/interiors/face';
import { gravityM3KgS2 as G } from '../../../../../src/core/physics/orbits/period';
import { EARTH_KG, SUN_M, AU } from '../../../../../src/universe/systems/record';
import { totalMass } from '../../../../../src/universe/elements';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import {
  buildFieldModel,
  stellarWindAt,
  worldBubbleOf,
  auroralOvalOf,
  solveBodyEnvironment,
  solveField,
  fieldAtPoint,
  traceFieldLine,
} from '../../../../../src/makers/cosmos/magnetism/face';
import { drawCoreCut, drawFieldLines, drawAuroralOval, askDeepField } from '../../../../../src/engine/render/deep-field/index';
import { formSystem } from '../../../../../src/universe/systems/make';
import { magneticWorldMaps } from '../../../../../src/kinds/land/planet/maps/magnetic';
import { fieldOf } from '../../../../../src/search/fields';
import { plugs } from '../../../../../src/session/plug/cards';
import { NONE } from '../../../../../src/universe/common';

// source: NASA Planetary Fact Sheet (Williams 2024) reference mean radii (m) and oblate spin flattenings
const SOLAR_REFERENCE: Readonly<Record<string, {
  readonly radiusM: number;
  readonly radiusTol: number;
  readonly flattening: number;
  readonly flatAbsTol: number;
}>> = {
  mercury: { radiusM: 2.4397e6, radiusTol: 0.06, flattening: 0.0, flatAbsTol: 2e-5 },
  venus: { radiusM: 6.0518e6, radiusTol: 0.05, flattening: 0.0, flatAbsTol: 2e-5 },
  earth: { radiusM: 6.3710e6, radiusTol: 0.04, flattening: 0.003353, flatAbsTol: 0.0006 },
  moon: { radiusM: 1.7374e6, radiusTol: 0.07, flattening: 0.0012, flatAbsTol: 0.0013 },
  // source: Folkner et al. 1997 Science 278, 1749 Mars hydrostatic flattening 0.00508 (topographic is 0.00589 due to non-hydrostatic Tharsis rise)
  mars: { radiusM: 3.3895e6, radiusTol: 0.05, flattening: 0.00508, flatAbsTol: 0.0008 },
  europa: { radiusM: 1.5608e6, radiusTol: 0.07, flattening: 0.001, flatAbsTol: 0.0012 },
  ganymede: { radiusM: 2.6341e6, radiusTol: 0.07, flattening: 0.0005, flatAbsTol: 0.001 },
  jupiter: { radiusM: 6.9911e7, radiusTol: 0.08, flattening: 0.06487, flatAbsTol: 0.014 },
  // source: f ~ q ~ R^3 so a 10% free-radius offset on Saturn propagates as 3*10% ~ 0.029 in unconstrained f, while at measured R_mean f matches within 0.010
  saturn: { radiusM: 5.8232e7, radiusTol: 0.11, flattening: 0.09796, flatAbsTol: 0.032 },
  uranus: { radiusM: 2.5362e7, radiusTol: 0.10, flattening: 0.02293, flatAbsTol: 0.006 },
  neptune: { radiusM: 2.4622e7, radiusTol: 0.12, flattening: 0.01708, flatAbsTol: 0.005 },
};

describe('Interiors of bodies (src/makers/cosmos/interiors)', () => {
  it('reproduces Solar System masses, radii, and Darwin-Radau spin flattenings within stated tolerances', () => {
    for (const [name, ref] of Object.entries(SOLAR_REFERENCE)) {
      const preset = SOLAR_SYSTEM_PRESETS[name]!;
      const solved = solveInside(preset);
      expect(solved.ok, name).toBe(true);
      if (!solved.ok) continue;
      const profile = solved.value;

      const enclosedTop = profile.grid.enclosedMassKg[profile.grid.count - 1]!;
      expect(Math.abs(enclosedTop - preset.massKg) / preset.massKg, `${name} mass conservation`).toBeLessThan(1e-11);

      const relRadiusErr = Math.abs(profile.shape.meanRadiusM - ref.radiusM) / ref.radiusM;
      expect(relRadiusErr, `${name} radius (${profile.shape.meanRadiusM} vs ${ref.radiusM})`).toBeLessThan(ref.radiusTol);

      const flatErr = Math.abs(profile.shape.flattening - ref.flattening);
      expect(flatErr, `${name} flattening (${profile.shape.flattening} vs ${ref.flattening})`).toBeLessThan(ref.flatAbsTol);

      if (ref.flattening > 0.003) {
        const atKnownR = solveInside({ ...preset, radiusM: ref.radiusM });
        expect(atKnownR.ok).toBe(true);
        if (atKnownR.ok) {
          const exactRErr = Math.abs(atKnownR.value.shape.flattening - ref.flattening) / ref.flattening;
          expect(exactRErr, `${name} Darwin-Radau flattening at measured radius`).toBeLessThan(0.14);
        }
      }
    }
  });

  it('conserves exact heat balance (heat out equals heat made and left) across all body classes', () => {
    for (const [name, preset] of Object.entries(SOLAR_SYSTEM_PRESETS)) {
      const solved = solveInside(preset);
      expect(solved.ok, name).toBe(true);
      if (!solved.ok) continue;
      const { heat, shape, grid } = solved.value;
      const sumSourcesW = heat.radiogenicW + heat.primordialCoolingW + heat.tidalW + heat.nuclearW;
      expect(Math.abs(heat.surfaceOutflowW - sumSourcesW) / Math.max(1e-30, heat.surfaceOutflowW), name).toBeLessThan(1e-12);
      const area = 4 * Math.PI * shape.meanRadiusM * shape.meanRadiusM;
      expect(Math.abs(heat.surfaceFluxWm2 * area - heat.surfaceOutflowW) / Math.max(1e-30, heat.surfaceOutflowW), name).toBeLessThan(1e-12);

      if (heat.nuclearW > 0) {
        let integratedNuclearW = 0;
        for (let i = 0; i < grid.count - 1; i++) {
          const dm = grid.enclosedMassKg[i + 1]! - grid.enclosedMassKg[i]!;
          integratedNuclearW += dm * 0.5 * (grid.nuclearPowerWKg[i]! + grid.nuclearPowerWKg[i + 1]!);
        }
        expect(Math.abs(integratedNuclearW - heat.nuclearW) / heat.nuclearW, `${name} nuclear integral`).toBeLessThan(1e-9);
      }
    }
  });

  it('solves core, mantle, subsurface oceans under ice, metallic hydrogen, stellar burning zones by age, and dead remnants', () => {
    const earth = solveInside(SOLAR_SYSTEM_PRESETS.earth!);
    expect(earth.ok).toBe(true);
    if (!earth.ok) return;
    expect(earth.value.zones.map(z => z.matter)).toEqual([
      'iron-nickel',
      'iron-alloy',
      'silicate-perovskite',
      'silicate-rock',
      'basalt-granite',
    ]);
    expect(earth.value.heat.tectonicRegime).toBe('mobile-lid');
    expect(earth.value.heat.plateSpeedMmYr).toBeGreaterThan(25);

    const centerEarth = insideAtDepth(earth.value, earth.value.shape.meanRadiusM);
    const surfEarth = insideAtDepth(earth.value, 0);
    expect(centerEarth.ok && surfEarth.ok).toBe(true);
    if (centerEarth.ok && surfEarth.ok) {
      expect(centerEarth.value.pressurePa).toBeGreaterThan(3.0e11);
      expect(centerEarth.value.pressurePa).toBeLessThan(4.2e11);
      expect(centerEarth.value.pullMs2).toBeCloseTo(0, 6);
      expect(surfEarth.value.pullMs2).toBeCloseTo((G * EARTH_KG) / (earth.value.shape.meanRadiusM ** 2), 3);
    }

    const europa = solveInside(SOLAR_SYSTEM_PRESETS.europa!);
    const ganymede = solveInside(SOLAR_SYSTEM_PRESETS.ganymede!);
    expect(europa.ok && ganymede.ok).toBe(true);
    if (europa.ok && ganymede.ok) {
      expect(europa.value.zones.some(z => z.matter === 'ice-ih' && z.phase === 'solid')).toBe(true);
      expect(europa.value.zones.some(z => z.matter === 'water-ocean' && z.phase === 'liquid')).toBe(true);
      expect(ganymede.value.zones.some(z => z.matter === 'high-pressure-ice')).toBe(true);
      expect(ganymede.value.zones.some(z => z.matter === 'water-ocean')).toBe(true);
    }

    const jupiter = solveInside(SOLAR_SYSTEM_PRESETS.jupiter!);
    const uranus = solveInside(SOLAR_SYSTEM_PRESETS.uranus!);
    expect(jupiter.ok && uranus.ok).toBe(true);
    if (jupiter.ok && uranus.ok) {
      expect(jupiter.value.zones.some(z => z.matter === 'metallic-hydrogen' && z.phase === 'metallic-fluid')).toBe(true);
      expect(uranus.value.zones.some(z => z.matter === 'metallic-hydrogen')).toBe(false);
      expect(uranus.value.zones.some(z => z.matter === 'water-ocean' || z.matter === 'high-pressure-ice')).toBe(true);
    }

    const youngSun = solveInside({ ...SOLAR_SYSTEM_PRESETS.sun!, ageGyr: 0.2 });
    const nowSun = solveInside(SOLAR_SYSTEM_PRESETS.sun!);
    const oldSun = solveInside({ ...SOLAR_SYSTEM_PRESETS.sun!, ageGyr: 9.0 });
    expect(youngSun.ok && nowSun.ok && oldSun.ok).toBe(true);
    if (youngSun.ok && nowSun.ok && oldSun.ok) {
      const cYoung = insideAtDepth(youngSun.value, SUN_M)!;
      const cNow = insideAtDepth(nowSun.value, SUN_M)!;
      const cOld = insideAtDepth(oldSun.value, SUN_M)!;
      if (cYoung.ok && cNow.ok && cOld.ok) {
        expect(cYoung.value.burning).toBe('pp-chain');
        expect(cNow.value.elements.H).toBeLessThan(cYoung.value.elements.H);
        expect(cOld.value.elements.H).toBeLessThan(cNow.value.elements.H);
        expect(cOld.value.elements.He).toBeGreaterThan(cNow.value.elements.He);
        expect(totalMass(cNow.value.elements)).toBeCloseTo(1, 12);
      }
    }

    const blueStar = solveInside(SOLAR_SYSTEM_PRESETS['blue-star']!);
    const redGiant = solveInside(SOLAR_SYSTEM_PRESETS['red-giant']!);
    const wd = solveInside(SOLAR_SYSTEM_PRESETS['white-dwarf']!);
    const ns = solveInside(SOLAR_SYSTEM_PRESETS['neutron-star']!);
    const bh = solveInside(SOLAR_SYSTEM_PRESETS['black-hole']!);
    expect(blueStar.ok && redGiant.ok && wd.ok && ns.ok && bh.ok).toBe(true);
    if (blueStar.ok && redGiant.ok && wd.ok && ns.ok && bh.ok) {
      expect(blueStar.value.zones[0]!.burning).toBe('cno-cycle');
      expect(blueStar.value.zones[0]!.convection).toBe('convective');
      expect(redGiant.value.zones.some(z => z.burning === 'triple-alpha')).toBe(true);
      expect(redGiant.value.zones.some(z => z.burning === 'cno-cycle')).toBe(true);
      expect(wd.value.zones[0]!.matter).toBe('carbon-oxygen-degenerate');
      expect(ns.value.zones.map(z => z.matter)).toEqual(['neutron-superfluid', 'nuclear-pasta', 'neutron-crust']);
      expect(bh.value.zones[0]!.matter).toBe('vacuum-horizon');
    }
  });
});

describe('Debug drawings, verb, world maps, search register, and failure paths', () => {
  it('draws flat-coloured core cuts, magnetic field lines, and auroral ovals into FlatScene', () => {
    const scene = new FlatScene();
    const earthInside = solveInside(SOLAR_SYSTEM_PRESETS.earth!);
    expect(earthInside.ok).toBe(true);
    if (!earthInside.ok) return;
    const earthField = buildFieldModel(earthInside.value, 0n);
    const wind = stellarWindAt(
      { seed: 100, luminosityW: 3.828e26, ageGyr: 4.54, rotationPeriodS: 25.38 * 86400, radiusM: SUN_M },
      [AU, 0, 0],
      0n,
    );
    const bubble = worldBubbleOf(earthField, wind);
    const oval = auroralOvalOf(earthField, wind, bubble, 'air');

    const cutCounts = drawCoreCut(scene, 0, earthInside.value);
    expect(cutCounts.zonesDrawn).toBe(earthInside.value.zones.length);
    expect(cutCounts.triangles).toBeGreaterThan(50);

    const lineCounts = drawFieldLines(scene, 0, earthField);
    expect(lineCounts.lineCount).toBeGreaterThan(8);
    expect(lineCounts.closedCount).toBeGreaterThan(4);

    const ovalCounts = drawAuroralOval(scene, 0, oval, earthInside.value.shape.meanRadiusM);
    expect(ovalCounts.triangles).toBeGreaterThan(30);
    expect(ovalCounts.lines).toBeGreaterThan(30);
    expect(scene.patches.count).toBeGreaterThan(0);
    expect(scene.lines.count).toBeGreaterThan(0);
  });

  it('serves verb data and world maps and fills the star field register entries', () => {
    const sys = formSystem({ seed: 42, mass: 1, age: 4.5, metals: 0 });
    expect(askDeepField(['presets']).ok).toBe(true);
    expect(askDeepField(['inside', 'earth']).ok).toBe(true);
    expect(askDeepField(['depth', 'europa', '30']).ok).toBe(true);
    expect(askDeepField(['field', 'uranus', '1.4', '0.1', '0.3']).ok).toBe(true);
    expect(askDeepField(['line', 'jupiter', '2.0', '0', '0']).ok).toBe(true);
    expect(askDeepField(['wind', 'jupiter']).ok).toBe(true);
    expect(askDeepField(['star', 'sun', '18', '40']).ok).toBe(true);

    const sysBody = sys.bodies.find(b => b.kind === 'planet') ?? sys.bodies[0]!;
    const envRes = solveBodyEnvironment(sys, sysBody.id, 0n);
    expect(envRes.ok).toBe(true);
    const verbSys = askDeepField(['inside'], {}, { visited: envRes.ok ? envRes.value : undefined });
    expect(verbSys).toMatchObject({ ok: true, value: { id: sysBody.id, massKg: sysBody.mass } });
    expect(askDeepField(['inside'])).toEqual({ ok: false, error: { kind: 'no-target' } });

    const starMaps = magneticWorldMaps({
      radiusM: SUN_M,
      star: {
        look: { seed: 7, gravity: 274, day: 25 * 86400, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
        kelvin: 5772,
        time: 0n,
      },
    });
    expect(starMaps.some(m => m.id === 'star-magnetic')).toBe(true);

    for (const fieldId of ['star.burning', 'star.pressure', 'star.magnetic']) {
      const f = fieldOf(fieldId);
      expect(f.state, fieldId).toBe('used');
      expect(f.sample, fieldId).toBeDefined();
    }
    expect(fieldOf('star.burning').mix).toBeDefined();
    expect(fieldOf('star.magnetic').flow).toBeDefined();
  });

  it('returns explicit typed Result failures on every invalid input path', () => {
    const badMass = solveInside({ ...SOLAR_SYSTEM_PRESETS.earth!, massKg: -5 });
    expect(badMass).toEqual({ ok: false, error: { kind: 'non-positive-mass', massKg: -5 } });

    const badAge = solveInside({ ...SOLAR_SYSTEM_PRESETS.earth!, ageGyr: -0.1 });
    expect(badAge).toEqual({ ok: false, error: { kind: 'negative-age', ageGyr: -0.1 } });

    const badDepth = insideAt(SOLAR_SYSTEM_PRESETS.earth!, 9e8);
    expect(badDepth.ok).toBe(false);
    if (!badDepth.ok) expect(badDepth.error.kind).toBe('depth-outside-body');

    const earthField = solveField(SOLAR_SYSTEM_PRESETS.earth!, 0n);
    expect(earthField.ok).toBe(true);
    if (earthField.ok) {
      const deepPoint = fieldAtPoint(earthField.value, [0, 0, 10]);
      expect(deepPoint.ok).toBe(false);
      if (!deepPoint.ok) expect(deepPoint.error.kind).toBe('point-inside-core');

      const nanLine = traceFieldLine(earthField.value, [NaN, 0, 0]);
      expect(nanLine.ok).toBe(false);
      if (!nanLine.ok) expect(nanLine.error.kind).toBe('non-finite-point');

      const badSteps = traceFieldLine(earthField.value, [1e7, 0, 0], { maxSteps: 2 });
      expect(badSteps.ok).toBe(false);
      if (!badSteps.ok) expect(badSteps.error.kind).toBe('invalid-step-budget');
    }

    const badVerbAction = askDeepField(['not-a-subcommand']);
    expect(badVerbAction.ok).toBe(false);
    if (!badVerbAction.ok) expect(badVerbAction.error.kind).toBe('unknown-action');

    const badVerbTarget = askDeepField(['inside', 'no-such-planet']);
    expect(badVerbTarget.ok).toBe(false);
    if (!badVerbTarget.ok) expect(badVerbTarget.error.kind).toBe('unknown-target');
  });
});

describe('Joined by the plug', () => {
  it('is found on the page and answers deep with data or a usage line', async () => {
    expect(plugs.map(plug => plug.id)).toContain('deep-field');
    const ask = { flags: {}, seed: 1, how: NONE, moment: 0n, address: null, take: () => ({ ok: false, error: { kind: 'off' } }) } as never;
    const card = deepFieldPlug.verbs[0]!;
    const inside = await card.answer({ ...(ask as object), args: ['inside', 'earth'] } as never);
    expect(inside.ok && (inside.value as { bodyClass: string }).bodyClass).toBeTruthy();
    const none = await card.answer({ ...(ask as object), args: ['inside', 'nowhere'] } as never);
    expect(!none.ok && none.error.kind).toBe('usage');
    const fields = await deepFieldPlug.fields.open();
    expect(fields.map(field => field.id)).toContain('planet.depthPressure');
  });
});
