import { failed, succeeded, type Result } from '../../core/result';
import { dot, sub, unit } from '../../core/math/vec';
import { numberOf } from '../../names/number';
import { webCentreMpc } from '../../session/flight/web';
import { placeOf, mpcOf } from '../../universe/catalogue/index';
import { nowIn } from '../../universe/time/now';
import type { Vec3 } from '../../universe/interface';
import { stoodFor, tileMpc } from '../../universe/web/stands';
import { WebTree } from '../../engine/render/web/tree';
import { FieldSource } from '../field/site';
import { webEdge } from '../field/web-edge';
import { Finder } from '../find/match';
import type { HuntRequest, Match } from './request';

type Checked = Generator<Match[], Result<void, { kind: 'catalogue'; say: string }>>;
const missing = (say: string): Result<never, { kind: 'catalogue'; say: string }> => failed({ kind: 'catalogue', say });

export function* places(request: HuntRequest, seed: number): Checked {
  const { target, level, budget, how, moment } = request;
  const now = nowIn(how, moment), source = new FieldSource(seed, how, now);
  const sky = source.sky;
  if (target.kind === 'disc' || target.kind === 'system') {
    const answers = sky.search({ kinds: ['spiral', 'barred spiral'], eta: now.eta }, placeOf(webCentreMpc), target.kind === 'disc' ? budget : 1);
    if (!answers.length) return missing('No spiral in reach of the web centre for seed ' + seed);
    for (const galaxy of answers) {
      const record = sky.recordNow(galaxy, now.eta);
      if (!record.ok) return missing(record.error.message);
      if (target.kind === 'disc') {
        const { axis, place, galaxy: { thickness, discScale } } = record.value;
        // source: at one disc scale length the sight line stays in a scale height when tan(tilt) <= height / length.
        const sine = Math.min(1, Math.abs(dot(axis, unit(sub(mpcOf(place), webCentreMpc)))));
        const tilt = Math.asin(sine), tiltDeg = tilt * 180 / Math.PI;
        const address = numberOf({ galaxy });
        if (!address) return missing('Could not number a disc');
        yield Math.tan(tilt) <= thickness ? [{ seed, address, score: thickness, facts: { thickness, tiltDeg, discScaleKpc: discScale } }] : [];
        continue;
      }
      const field = source.far.field(galaxy);
      if (!field) return missing('Star field not in yet for ' + numberOf({ galaxy }));
      const finder = new Finder(sky, seed);
      const unitPc = field.ctx.units.kpcPerUnit * 1000;
      finder.move({ galaxy, at: [0, 0, 0], unitPc, how, now, stars: [] });
      const { question, host } = target;
      const fits = (v: number, limits?: [number, number]) => !limits || v >= limits[0] && v <= limits[1];
      const stars = field.ring([0, 0, 0], 0);
      if (!stars.length) return missing('No stars in the central cells of ' + numberOf({ galaxy }));
      for (const star of stars.slice(0, budget)) {
        const system = finder.system(star), distancePc = finder.away(star);
        const suns = system.bodies.filter(b => b.kind === 'star').length;
        const matches: Match[] = [];
        if (fits(distancePc, question.range.distance) && fits(suns, question.range.suns)) for (const body of system.bodies) {
          const rank = finder.fits(question, body, system);
          if (rank === null) continue;
          const parent = system.bodies.find(b => b.id === body.about && b.kind === 'star');
          if (host && (!parent || finder.fits(host, parent, system) === null)) continue;
          const address = numberOf({ galaxy, star, body: body.id });
          if (!address) return missing('Could not number a matching body');
          const ring = body.ring;
          matches.push({ seed, address, score: question.order === 'near' ? -distancePc : rank, facts: {
            distancePc, suns, radiusM: body.radius, massKg: body.mass, temperatureK: body.kind === 'star' ? body.temperature : body.warmth,
            moons: system.bodies.filter(b => b.kind === 'moon' && b.about === body.id).length,
            ...ring && { ringInnerM: ring.inner, ringOuterM: ring.outer, ringDepth: ring.depth },
            ...parent && { hostK: parent.temperature },
          } });
        }
        yield matches;
      }
    }
    return succeeded(undefined);
  }

  const widthMpc = tileMpc(level), side = Math.ceil(Math.cbrt(budget));
  for (let i = 0; i < budget; i++) {
    const cell = webCentreMpc.map((x, axis) => Math.floor(x / widthMpc) + Math.floor(i / side ** axis) % side - Math.floor(side / 2)) as Vec3;
    const address = [level, ...cell].join('/');
    if (target.kind === 'edge') {
      const { neighbour, left, right } = webEdge(source, cell.map((x, k) => (x + (k === 0 ? 0 : .5)) * widthMpc));
      const { worstRatio, atMpc, samples, mismatches } = neighbour;
      yield mismatches && atMpc ? [{ seed, address, score: worstRatio, facts: { left, right, worstRatio, atMpc, samples, mismatches } }] : [];
      continue;
    }
    const rows = sky.tileRows({ level, cell });
    if (rows.missing) return missing(address + ' is missing ' + rows.missing + ' catalogue rows');
    const tree = new WebTree();
    tree.addTile({ level, cell }, rows);
    const resolvedSun = tree.lightSun.subarray(0, tree.count).reduce((total, v) => total + v, 0);
    // source: WebSea.block, unresolved r-band light density times the comoving volume opened.
    const beforeSun = stoodFor(level - 1).lightSun * widthMpc ** 3;
    const afterSun = resolvedSun + stoodFor(level).lightSun * widthMpc ** 3;
    const changeSun = afterSun - beforeSun;
    const score = Math.abs(changeSun);
    yield (target.kind === 'hole' ? !rows.count : score > 0) ?
      [{ seed, address, score, facts: { level, galaxies: rows.count, beforeSun, afterSun, changeSun, widthMpc } }] : [];
  }
  return succeeded(undefined);
}
