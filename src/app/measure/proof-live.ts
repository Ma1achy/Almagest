import { type Frame } from '../../core/frames';
import { mat3ToQuat } from '../../core/camera';
import { BALL_FLOATS, BallRows, viewAxes } from '../../engine/body/frame';
import { direction, faceOf, finestLevel, texelM } from '../../core/cube';
import type { PageTable } from '../../kinds/planet/land/table';
import { drawnOf } from '../../engine/body/scene';
import { LENS_PLACES, bentScene } from '../../engine/light/lens/places';
import { dot, len, mul, sub, type V3 } from '../../engine/solid/vec';
import { channelBands } from '../../makers/galaxy/spectra';
import { keyOf } from '../../universe/catalogue';
import { facing } from '../../ui/travel';
import { BANDS, BANDS_UM, Missing, type ProofEngine } from './proof';
import { counters, hostReadings, passNames } from './proof-counters';
import { footsteps } from './proof-feet';
import { fieldProbe } from './proof-field';
import { bends, blackBody, clockReading, starlight } from './proof-laws';
import type { Visit } from './proof-session';
import type { LoadedPlace } from '../bench/load-place';

export function residentTexelPx(table: Pick<PageTable, 'find'>, ball: number, radiusM: number, n: V3, distanceM: number, focalPx: number, targetPx: number) {
  if (!(distanceM > 0)) throw Error('Ground distance ' + distanceM + ' m');
  const { face, u, v } = faceOf(n);
  // source: land.wgsl land_level and land_h, the wider of the two levels sampled, down to the first resident ancestor.
  const rootPx = texelM(radiusM, 0) * Math.max(...n.map(Math.abs)) ** 1.5 * focalPx / distanceM;
  const level = Math.min(finestLevel(radiusM), Math.max(0, Math.floor(Math.log2(rootPx / targetPx))));
  for (let l = level; l >= 0; l--) {
    const cells = 2 ** l;
    const cell = (x: number) => Math.min(cells - 1, Math.floor((x + 1) * cells / 2));
    if (table.find({ ball, face, level: l, i: cell(u), j: cell(v) }) >= 0) return rootPx / cells;
  }
  throw Error('0 resident pages under the sample');
}

export function groundSample(visit: Visit) {
  const { land, frame } = visit.session.renderer.inspection;
  const at = land.under;
  if (!frame || !at?.sphere.land) throw new Missing('No ground in the body pass');
  const page = drawnOf(at.sphere.land, at.sphere.radiusM, at.n);
  if (!page) throw new Missing('No page below the eye');
  const aboveM = at.highM - page.high;
  const projected = (n: V3, distanceM: number) => residentTexelPx(land.table, at.row, at.sphere.radiusM, n, distanceM, frame.focal, land.made.texelPx);
  let texelPx = projected(at.n, aboveM);
  const s = visit.session, frames = s.flightFrames();
  const solid = frames.solid?.find(b => b.frame.id.endsWith('/' + at.sphere.id));
  if (!solid) throw new Missing('No ground axes');
  const axes = viewAxes(s.camera, frames, solid.ground);
  const eye = mul(at.n, at.sphere.radiusM + at.highM);
  for (const word of land.table.entries) {
    if (!word) continue;
    const p = land.table.nameOf((word & 0xffff) - 1);
    if (p.ball !== at.row) continue;
    const step = 2 / 2 ** p.level, n = direction(p.face, (p.i + .5) * step - 1, (p.j + .5) * step - 1);
    const sample = drawnOf(at.sphere.land, at.sphere.radiusM, n);
    if (!sample) continue;
    const to = sub(mul(n, at.sphere.radiusM + sample.high), eye), ahead = -dot(to, axes[2]!);
    if (ahead <= 0 || dot(to, n) >= 0 || Math.abs(dot(to, axes[0]!)) * frame.focal > frame.width * ahead / 2 ||
      Math.abs(dot(to, axes[1]!)) * frame.focal > frame.height * ahead / 2) continue;
    texelPx = Math.max(texelPx, projected(n, len(to)));
  }
  return { aboveM, texelPx, targetPx: land.made.texelPx, heightM: page.high, slackM: page.slack, known: page.known };
}

export function readings(visit: Visit, place: LoadedPlace): ProofEngine {
  const s = visit.session, r = s.renderer;
  const frame = () => {
    const f = r.inspection.frame;
    if (!f) throw new Missing('No spheres in the body pass');
    return f;
  };
  const memory = () => {
    if (!r.gpu.memory?.active) throw new Missing('Device memory tracking unavailable');
    return r.gpu.memory;
  };
  return {
    async frames() {
      const eye = visit.eye, f = frame(), path = [];
      for (let p: Frame | null = eye.frame; p; p = p.parent) path.unshift(p.kind);
      const ground = r.inspection.land.under;
      if (!ground) throw new Missing('No height in the ground buffer');
      const distances = f.order.map((_, i) => f.balls[i * BALL_FLOATS + BallRows.float('dir', 'dist')]!);
      return { path, radiusShare: len(eye.offset) / eye.frame.radius, maxOffsetM: Math.max(...distances) * 1e3,
        nearM: groundSample(visit).aboveM, errorMm: Math.abs(ground.highM - ground.aboveKm * 1e3) * 1e3 };
    },
    async detail() {
      const { land } = r.inspection, ground = groundSample(visit);
      const patches = { levels: [...land.table.byLevel], held: land.made.held, deepest: land.made.deepest,
        limit: land.table.limit, late: land.made.late, texelPx: ground.texelPx, targetPx: ground.targetPx };
      await visit.open('disc', 'detail');
      await visit.draw();
      const { nodes = [], rootLevel = 0 } = r.getDebugOctree('dust') ?? {}, c = counters(s);
      return { ...patches, bricks: c.bricks, overflow: c.overflow + nodes.filter(n => n.missing).length,
        brickLevel: nodes.reduce((m, n) => Math.max(m, n.level - rootLevel), 0),
        stars: c.stars, starLevels: c.starLevels };
    },
    async field() {
      const probe = fieldProbe(place.record, place.place.seed);
      s.setCameraMode('fly');
      s.setCamera({ flyQuat: mat3ToQuat(facing(probe.look, [0, 0, 1]).flat()) });
      await visit.draw();
      if (s.obs.universeAt !== keyOf(place.record.address))
        throw Error('The eye left the requested galaxy');
      return probe.read(s.camera, async () => { await visit.beat(); });
    },
    async clock() {
      const system = s.starSystem.system;
      if (!system) throw new Missing('No orbital record');
      return clockReading(s.clock, system, async () => {
        s.markDirty();
        await visit.draw();
        if (!r.bodies) throw Error('0 bodies after moving the clock');
        return r.bodies;
      });
    },
    async spectrum() {
      const star = frame().order.find(b => b.albedo === undefined);
      if (!star) throw new Missing('No stellar temperature');
      const wavelengthsUm = [];
      for (const [i, um] of BANDS_UM.entries()) {
        visit.note(BANDS[i]!);
        s.observeBands([{ um }, { um }, { um }]);
        await visit.draw();
        wavelengthsUm.push(s.obs.bandWavelengthsUm[1]);
      }
      return { wavelengthsUm, ...blackBody(star.temperatureK) };
    },
    async light() {
      return { ...starlight(frame(), channelBands(s.obs)[1]!),
        missing: 'The shared light calculation is available. Separate readings from all three hosts are missing.' };
    },
    async lens() {
      const system = r.bodies;
      if (!system) throw new Missing('No system for lens scenes');
      for (const id of ['hole-before-galaxy', 'galaxy-cluster-lens']) {
        const lens = LENS_PLACES.find(l => l.id === id)!;
        visit.note(lens.name);
        visit.body(bentScene(system, lens.bent, s.clock.now));
        await visit.draw();
        if (r.bodies?.bent?.kind !== lens.bent.kind || !frame().order.length) throw Error('0 lens bodies for ' + lens.name);
      }
      return bends();
    },
    async hosts() {
      visit.pose(place.at(.1));
      const surface = await visit.trace();
      const bytes = (name: string) => memory().byLabel().find(x => x.label === name)?.bytes ?? 0;
      const items = bytes('items'), points = bytes('points');
      const galaxy = await visit.open('galaxy');
      await visit.draw();
      visit.pose(galaxy.at(.1));
      const sky = await visit.trace();
      return hostReadings(surface, sky, items, r.inspection.pool?.dust ?? 0, points);
    },
    async feet() { return footsteps(visit); },
    async cost() {
      visit.pose(place.at(.1));
      const moving = await visit.trace(false, true), timesMs: Record<string, number> = {};
      for (const p of moving.passes) if (p.inFrame && p.ok) {
        const name = p.name || p.kind;
        timesMs[name] = (timesMs[name] ?? 0) + Number(p.end - p.begin) / 1e6;
      }
      s.markDirty();
      await visit.draw();
      const still = await visit.trace(true);
      return { liveBytes: memory().snapshot().liveBytes, draws: moving.draws, passes: passNames(moving),
        still: passNames(still), timesMs, canTime: !!r.device?.features.has('timestamp-query') };
    },
  };
}
