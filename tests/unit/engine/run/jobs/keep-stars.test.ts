import { afterEach, expect, it, vi } from 'vitest';
import { DEAR_MS, Jobs, jobKey, type Crew, type JobSource } from '../../../../../src/engine/run/jobs/queue';
import { roomBytes, Shelf, type Note, type Room } from '../../../../../src/engine/run/memory/shelf';
import { slices } from '../../../../../src/engine/run/memory/slices';
import { plumeJobs, type TrailAsk } from '../../../../../src/kinds/built/plume/jobs';
import type { CurveAsk } from '../../../../../src/kinds/cosmos/star/corona/curve-asks';
import type { PulsarWebThreadAsk } from '../../../../../src/kinds/cosmos/star/corona/pulsar-web-threads';
import type { ShellAsk } from '../../../../../src/kinds/cosmos/star/corona/shell-points';
import type { ThreadAsk } from '../../../../../src/kinds/cosmos/star/corona/threads/lines';
import { EJECTION, fewer, ropeNear, type LineAsk, type RopeAsk } from '../../../../../src/kinds/cosmos/star/corona/white';
import { stellarJobs, type MatCutAsk, type StellarJob } from '../../../../../src/kinds/cosmos/star/jobs';
import { SOURCE } from '../../../../../src/makers/cosmos/magnetism/star/sun-rows';
import { starNow } from '../../../../../src/makers/cosmos/magnetism/star/poles';
import { threadAsks } from '../../../../../src/kinds/cosmos/star/corona/active-regions';
import type { ArcAsk } from '../../../../../src/makers/life/star-life/flight/arc';
import { KEPT_ARC_FIELD, keptSurfaceField } from '../../../../../src/makers/life/star-life/growth/surface-noise';
import { steps } from '../../../../../src/universe/time/clock';

afterEach(() => { vi.unstubAllGlobals(); });

function bytesOf(value: unknown): Uint8Array {
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  if (value && typeof value === 'object') {
    const parts: Uint8Array[] = [];
    for (const [k, v] of Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a < b ? -1 : 1)) {
      parts.push(new TextEncoder().encode(k + ':'), bytesOf(v), new Uint8Array([0]));
    }
    const out = new Uint8Array(parts.reduce((sum, p) => sum + p.byteLength, 0));
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.byteLength; }
    return out;
  }
  return new TextEncoder().encode(JSON.stringify(value));
}

function memoryRoom(): Room & { readonly all: Map<string, { note: Note; made: object }> } {
  const all = new Map<string, { note: Note; made: object }>();
  return {
    all,
    get: async name => all.get(name)?.made,
    put: async (note, made) => { all.set(note.name, { note, made }); },
    touch: async (name, used) => { const had = all.get(name); if (had) had.note = { ...had.note, used }; },
    drop: async names => { for (const name of names) all.delete(name); },
    notes: async () => [...all.values()].map(item => item.note),
  };
}

const smallField = { m: [0.1, -0.2, 2.3] as [number, number, number], rss: SOURCE, poles: [{ at: [0.95, 0.1, 0.2] as [number, number, number], q: 12 }, { at: [0.94, 0.15, 0.2] as [number, number, number], q: -12 }] };
const smallArcField = { m: KEPT_ARC_FIELD.m, rss: KEPT_ARC_FIELD.rss, poles: KEPT_ARC_FIELD.poles.slice(0, 8), twists: KEPT_ARC_FIELD.twists.slice(0, 2) };
const matAsk: MatCutAsk = { star: { field: smallField, seed: 3, super: 0.043, hours: 100 }, form: { seed: 5, days: 10, rot: 0.2 }, coverMean: 0.4, soft: 0.42 };
const arcAsk: ArcAsk = { field: smallArcField, radiusM: 6.957e8, seed: 1, strands: 12, planet: -0.55, au: 0.72, planetM: 6.052e6, yearDays: 224.7, out: 1e20, back: 5e19, flight: 86400 * 3, powerOut: 1e24, powerBack: 5e23 };
const spiculeAsk: CurveAsk = { of: 'spicules', seed: 7902, points: 10, reach: 0.05, star: { mm: 690, spic: 1, seed: 3, super: 0.043, hours: 100 }, eye: { eye: [-0.87, 0.16, 0.61], ahead: [-0.19, 0.25, -0.95], right: [0.3, 0.94, 0.18], half: 0.04 } };
const curtainAsk: CurveAsk = { of: 'curtain', seed: 91, points: 12, star: { mm: 690, hours: 100 }, curtain: { mid: [1, 0, 0], along: [0, 1, 0], length: 120, height: 36, thick: 2.2, threads: 40, depth: 1.1, feet: 4 } };
const fibrilAsk: CurveAsk = { of: 'fibrils', seed: 9202, points: 8, per: 0.08, most: 120, star: { mm: 690, spic: 1, seed: 3, super: 0.043, hours: 100, net: 14, field: smallField }, eye: { eye: [0, 0, 1.3], ahead: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0], half: 0.08, wide: 0.06, high: 0.06 } };
const followAsk: LineAsk = { m: [0.1, -0.2, 2.3], rss: SOURCE, poles: [0.95, 0.1, 0.2, 12, 0.94, 0.15, 0.2, -12] };
const threadAsk: ThreadAsk = {
  seed: 3, mm: 690, hours: 100, m: [0.1, -0.2, 2.3], rss: SOURCE, poles: [0.95, 0.1, 0.2, 12, 0.94, 0.15, 0.2, -12], peak: 3000,
  region: { plus: [0.98, 0.1, 0.17], minus: [0.96, 0.2, 0.18], area: 0.002, uid: 7 }, others: [[-0.5, 0.6, 0.6]], sort: 'sun', bundles: 4, per: 4, storm: 0.55,
};
const ropeAsk: RopeAsk = ropeNear(EJECTION, [0, 0, 40]);
const webAsk: PulsarWebThreadAsk = { seed: 4, stretch: 1.25, density: 0.2 };
const pointsAsk: ShellAsk = { seed: 4, density: 0.01 };
const trailAsk: TrailAsk = { craft: 'three-to-the-moon', timeS: 40 };

const CASES: readonly (readonly [JobSource, string, unknown])[] = [
  [plumeJobs, 'trail', trailAsk],
  [stellarJobs, 'mat-cut', matAsk],
  [stellarJobs, 'arc', arcAsk],
  [stellarJobs, 'curves', spiculeAsk],
  [stellarJobs, 'curves', curtainAsk],
  [stellarJobs, 'curves', fibrilAsk],
  [stellarJobs, 'follow', followAsk],
  [stellarJobs, 'threads', threadAsk],
  [stellarJobs, 'rope', ropeAsk],
  [stellarJobs, 'web', webAsk],
  [stellarJobs, 'points', pointsAsk],
];

it('keeps all nine jobs with steps and no dear job left unkept in plume or stellar', () => {
  for (const source of [plumeJobs, stellarJobs]) {
    for (const [job, plan] of Object.entries(source.jobs)) {
      if (plan.estimateMs > DEAR_MS) {
        expect(plan.keep, `${source.id}/${job} keep`).toBeTruthy();
        expect(plan.steps, `${source.id}/${job} steps`).toBeTypeOf('function');
        expect(plan.sliceMs?.({}), `${source.id}/${job} sliceMs`).toBeGreaterThan(0);
      }
    }
  }
  expect(plumeJobs.jobs.trail.alone?.(trailAsk)).toBe('plume three-to-the-moon');
});

it('gives the exact same bytes when the same question is asked twice (and after another question)', async () => {
  for (const [source, job, ask] of CASES) {
    const first = await source.jobs![job]!.run(ask);
    if (source.id === 'plume') await source.jobs![job]!.run({ craft: 'winged-carrier', timeS: 20 });
    const again = await source.jobs![job]!.run(ask);
    expect(bytesOf(again), `${source.id}/${job}`).toEqual(bytesOf(first));
  }
}, 120_000);

it('takes all nine jobs from the shelf on a second start without running a worker, and invalidates when laws change', async () => {
  const room = memoryRoom();
  const slowClock = () => { let ms = 0; return () => ms += 30; };
  const visit = async (laws: Record<string, string>) => {
    vi.stubGlobal('__ALMAGEST_LAWS__', laws);
    const ran: string[] = [];
    const crew: Crew = {
      size: 2,
      run: async (sourceId, job, data) => {
        ran.push(`${sourceId}/${job}`);
        const source: JobSource = sourceId === plumeJobs.id ? plumeJobs : stellarJobs;
        return await source.jobs![job]!.run(data);
      },
      stop() {},
    };
    // source: shelf.ts roomBytes, the room of a browser that still gives four gigabytes; what hangs on the view has a sixteenth of it
    const shelf = new Shelf(room, roomBytes(2 ** 32));
    const jobs = new Jobs(crew, () => {}, shelf, undefined, slowClock());
    const answers: Uint8Array[] = [];
    try {
      for (const [source, job, ask] of CASES) {
        const made = await jobs.request(source, job, ask, 'screen');
        answers.push(bytesOf(made));
      }
      await shelf.settled();
    } finally {
      jobs.stop();
    }
    return { ran, answers };
  };

  const first = await visit({ plume: 'plume-v1', stellar: 'stellar-v1' });
  expect(first.ran).toHaveLength(CASES.length);
  expect(room.all.size).toBe(CASES.length);
  for (const name of room.all.keys()) expect(name).toMatch(/^(plume-v1|stellar-v1)\|/);

  const second = await visit({ plume: 'plume-v1', stellar: 'stellar-v1' });
  expect(second.ran).toEqual([]);
  expect(second.answers).toEqual(first.answers);

  const changed = await visit({ plume: 'plume-v2', stellar: 'stellar-v2' });
  expect(changed.ran).toHaveLength(CASES.length);
  expect(changed.answers).toEqual(first.answers);
}, 120_000);

it('ends with the exact same bytes when paused at every piece and after cancelling mid-way', async () => {
  for (const [source, job, ask] of CASES) {
    const whole = await source.jobs![job]!.run(ask);
    let clockMs = 0;
    const stepRunner = slices([source], undefined, () => clockMs += 100);
    let reply = await stepRunner({ id: 1, source: source.id, job, data: ask, slices: true });
    let pauses = 0;
    while (reply && 'paused' in reply.reply) {
      pauses++;
      reply = await stepRunner({ id: 1, step: 'resume' });
    }
    expect(pauses, `${source.id}/${job} pauses`).toBeGreaterThan(0);
    expect(reply && 'made' in reply.reply, `${source.id}/${job} finished`).toBe(true);
    expect(bytesOf(reply && 'made' in reply.reply ? reply.reply.made : null), `${source.id}/${job} bytes`).toEqual(bytesOf(whole));

    const cancelRunner = slices([source], undefined, () => clockMs += 100);
    const firstPause = await cancelRunner({ id: 2, source: source.id, job, data: ask, slices: true });
    expect(firstPause && 'paused' in firstPause.reply, `${source.id}/${job} paused before drop`).toBe(true);
    await cancelRunner({ id: 2, step: 'drop' });
    const afterCancel = await source.jobs![job]!.run(ask);
    expect(bytesOf(afterCancel), `${source.id}/${job} clean after drop`).toEqual(bytesOf(whole));
  }
}, 120_000);

it('uses compact distinct shelf keys even for large pole lists and normalizes web density', () => {
  const now = starNow({ seed: 3, teff: 5769, logg: 4.445, radius: 0.992, lum: 0.982, period: 25.52 }, steps(33900 * 3600));
  const sphere = { id: 'A', position: [0, 0, 0] as [number, number, number], radiusM: 6.9e8, temperatureK: 5769, star: { seed: 3, day: 25.52 * 86400, gravity: 274, axes: [1, 0, 0, 0, 1, 0, 0, 0, 1] } };
  const bigMat: MatCutAsk = { ...matAsk, star: { ...matAsk.star, field: keptSurfaceField() } };
  const bigArc: ArcAsk = { ...arcAsk, field: KEPT_ARC_FIELD };
  const bigFollow: LineAsk = { m: now.m, rss: SOURCE, poles: fewer(now.poles) };
  const bigThread = threadAsks(sphere, now, 33900, [0, 0, 3], true)[0]!;
  const bigFib: CurveAsk = { ...fibrilAsk, star: { ...fibrilAsk.star, field: { m: now.m, rss: SOURCE, poles: now.poles } } };
  const bigPairs: readonly (readonly [StellarJob, unknown, unknown])[] = [
    ['mat-cut', bigMat, { ...bigMat, coverMean: 0.41 }],
    ['arc', bigArc, { ...bigArc, seed: 2 }],
    ['follow', bigFollow, { ...bigFollow, rss: 2.6 }],
    ['threads', bigThread, { ...bigThread, hours: bigThread.hours + 1 }],
    ['curves', bigFib, { ...bigFib, seed: bigFib.seed + 1 }],
  ];
  for (const [job, a, b] of bigPairs) {
    const keyA = jobKey(stellarJobs, job, a), keyB = jobKey(stellarJobs, job, b);
    expect(keyA.length, `${job} key compact`).toBeLessThan(128);
    expect(keyA, `${job} key sensitive`).not.toBe(keyB);
  }
  expect(jobKey(stellarJobs, 'web', { seed: 4, stretch: 1.25 })).toBe(jobKey(stellarJobs, 'web', { seed: 4, stretch: 1.25, density: 1 }));
  expect(jobKey(stellarJobs, 'web', { seed: 4, stretch: 1.25, density: 0.5 })).not.toBe(jobKey(stellarJobs, 'web', { seed: 4, stretch: 1.25, density: 1 }));
});

it('skips saving warm plume trail renewals that finish under 20 ms', async () => {
  const room = memoryRoom();
  const shelf = new Shelf(room);
  let nowMs = 0;
  const crew: Crew = {
    size: 1,
    run: async (_source, _job, data) => {
      nowMs += (data as TrailAsk).timeS === 40 ? 400 : 1;
      return await plumeJobs.jobs.trail.run(data as TrailAsk);
    },
    stop() {},
  };
  const jobs = new Jobs(crew, () => {}, shelf, undefined, () => nowMs);
  try {
    await jobs.request(plumeJobs, 'trail', { craft: 'three-to-the-moon', timeS: 40 }, 'screen');
    await jobs.request(plumeJobs, 'trail', { craft: 'three-to-the-moon', timeS: 44 }, 'screen');
    await shelf.settled();
    expect(room.all.size).toBe(1);
    expect([...room.all.keys()][0]).toContain('"timeS":40');
  } finally {
    jobs.stop();
  }
});

it('carries the radius of each accepted magnetic ray step into the next step', () => {
  const hypot = Math.hypot;
  let previousX: number | undefined, previousY: number | undefined, previousZ: number | undefined;
  let repeated = 0;
  Math.hypot = (x, y, z) => {
    if (x === previousX && y === previousY && z === previousZ) repeated++;
    previousX = x;
    previousY = y;
    previousZ = z;
    return hypot(x, y, z);
  };
  try {
    stellarJobs.jobs.follow.run(followAsk);
  } finally {
    Math.hypot = hypot;
  }
  expect(repeated).toBe(0);
});
