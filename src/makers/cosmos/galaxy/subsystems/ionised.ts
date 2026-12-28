import type { showcaseGas } from '../generator/gas/hii-nebulae';
import { MILKY_WAY } from '../catalogue/milky-way';
import { DIG_FRACTION, DIG_HEIGHT_KPC } from '../physics/dust/gas/grid/maps';
import { reynoldsLayer } from '../physics/gas/flow/reynolds';
import { ALPHA_B, PC_CM, absorbedRate, nebularFraction, recombination, stromgrenPc, ionisingSite } from '../physics/gas/light/ionisation';
import { randF32 } from '../../../../core/random/rng';
import { STREAM_PHOTO_KNOTS } from '../../../../universe/stream/names';
import { SplatArchetype, SplatComponent } from '../types';
import { smoothstep01, type GalaxyStructureContext } from './galaxy-field';
import { quatFromTangentAndNormal } from './disc/rotation';
import { emitStarClustersSubsystem, type ObRootDonor } from './stars/star-clusters';
import { SplatBufferWriter } from './writer';

export function emitIonisedGas(writer: SplatBufferWriter, ctx: GalaxyStructureContext, count: number,
  light: number, activity: number, exact: boolean, donors?: readonly ObRootDonor[], showcase?: typeof showcaseGas) {
  const gas = ctx.gas!;
  if (!gas.tables?.mH2 || !gas.sigma) return;
  const pc = 1000 * gas.kpcPerUnit;
  const ranks = 960;
  if (!donors) {
    const records: ObRootDonor[] = [];
    emitStarClustersSubsystem(new SplatBufferWriter(ranks), { ...ctx, anchors: [] }, {
      nAgnMax: 0, agnLum1e6LsunR: 0, agnStrength: 0,
      nGcMax: 0, gcLum1e6LsunR: 0, gcStrength: 0,
      nObMax: ranks, obLum1e6LsunR: 1, sfActivity: activity, exactBudgetMode: true,
    }, { sceneRevision: 'gas', records }, showcase?.clusters);
    donors = records;
  }
  const sites = [];
  let photons = 0;
  const bubbles: GalaxyStructureContext['superbubbles'] = [];
  const rate = absorbedRate(gas, showcase ? activity : smoothstep01(0, .05, activity));
  const unmapped = ctx.hii ? ctx.hii.smoothQ / Math.max(ctx.hii.q, 1) : 1;
  const loose = 1 - (ctx.hii?.massShare ?? 0);
  const ledger = gas.ionised = { photons: 0, diffuse: 0, ha: 0, hb: 0, hydrogen: 0, mapped: 0, mappedStars: 0 };
  const reynolds = gas.tables.profiles.ring !== undefined;
  const measured = !showcase && reynolds ? Math.min(1, gas.frame.params.localIsm ?? 0) : 0;
  for (const donor of donors) {
    if (donor.id.candidateIndex >= ranks || sites.length >= count) break;
    if (donor.logAgeYr >= 6 + Math.log10(12)) continue;
    const site = ionisingSite(gas, donor, showcase?.locate);
    site.weight *= 1 - smoothstep01(9, 12, site.ageMyr);
    if (measured) site.weight *= 1 - measured *
      (1 - smoothstep01(1, 1.2, Math.hypot(site.x * gas.kpcPerUnit - MILKY_WAY.r0Kpc, site.y * gas.kpcPerUnit)));
    photons += site.weight;
    sites.push(site);
  }
  ctx.superbubbles = gas.frame.superbubbles = bubbles;
  if (!photons) return;
  const diffuseSigma = Math.sqrt(2 / Math.PI) * (showcase ? showcase.heightKpc : DIG_HEIGHT_KPC) * 1000;
  const parents = sites.length;
  const limit = exact ? count : Math.min(4 * parents, count);
  const extended = reynolds && count > limit ? reynoldsLayer(gas) : [];
  const regions = extended.length <= count - limit ? extended : [];
  const wim = regions.reduce((a, r) => a + (r.diffuse ? r.share : 0), 0);
  const local = regions.reduce((a, r) => a + (r.diffuse ? 0 : r.share), 0);
  let lineBudget = 0;
  const diffuseOf = (age: number) => reynolds ? DIG_FRACTION : .10 + .25 * smoothstep01(1, 6, age);
  const ages = (age: number) => Math.log10(1 + 2 * Math.tanh((age - 1) / 2)) + 6;
  const budget = { photons: 0, regions: 0, diffuse: 0, away: 0, stay: 0 };
  for (const [i, s] of sites.entries()) {
    const share = s.weight / photons, away = diffuseOf(s.ageMyr), line = light * share * nebularFraction(rate * share, light * share, ages(s.ageMyr), s.logZ);
    const alone = Math.floor(limit / parents) + Number(i < limit % parents) < 2;
    budget.photons += alone ? 0 : share * (1 - away) * (1 - unmapped);
    budget.regions += alone ? 0 : line * (1 - away) * (1 - unmapped);
    budget.diffuse += alone ? 0 : line * away;
    budget.away += alone ? 0 : share * away;
    budget.stay += alone ? 0 : share * (1 - away);
  }
  const inRegions = budget.photons > 0 ? Math.min(1 + .9 * budget.diffuse / budget.regions, ctx.hii!.usedQ / rate / budget.photons) : 1;
  const inDiffuse = showcase ? 1 + (1 - inRegions) * budget.regions / Math.max(budget.diffuse, 1e-30)
    : ctx.hii && budget.away > 0 ? ctx.hii.diffuseQ / rate / budget.away : 1;
  const inSmooth = !showcase && ctx.hii && budget.away > 0 ? ctx.hii.smoothUsed / rate / Math.max(budget.stay, 1e-30) : unmapped;
  function record(q: number, density: number, diffuse: boolean) {
    const line = recombination(q, density);
    ledger.photons += q;
    ledger.diffuse += diffuse ? q : 0;
    ledger.ha += line.ha;
    ledger.hb += line.hb;
    ledger.hydrogen += line.hydrogen;
  }
  for (const [i, site] of sites.entries()) {
    const share = site.weight / photons;
    if (!share && !exact) continue;
    const s = { ...site, q: rate * share / 8 };
    const logAge = ages(s.ageMyr);
    const lum = light * share;
    const fNeb = nebularFraction(rate * share, lum, logAge, s.logZ);
    lineBudget += lum * fNeb;
    const diffuse = diffuseOf(s.ageMyr);
    const radius = stromgrenPc(s.q * (1 - diffuse), s.density);
    // source: ESTIMATE, wind power from O-star Q
    const shell = 28 * (s.q / 1e49 / s.density) ** .2 * s.ageMyr ** .6;
    bubbles.push({ parentRank: s.id, x: s.x, y: s.y, z: s.z, radius: shell / pc, aspect: 1.3, angleRad: s.tangent,
      harmA2: .12, harmP2: s.id * 2.4, harmA3: .09, harmP3: s.id * 3.7 });
    if (ctx.anchors.length < 1600) ctx.anchors.push({ x: s.x, y: s.y, z: s.z, radius: radius / pc,
      lum1e6Lsun: lum, logAge, logZ: s.logZ, kind: 2 });
    const slots = Math.floor(limit / parents) + Number(i < limit % parents);
    const parts = Math.min(4, slots);
    const split = randF32(ctx.params.seed, STREAM_PHOTO_KNOTS, 50000 + s.id, 16);
    const secondary = .20 + .20 * split;
    const lag = .5 + 3 * randF32(ctx.params.seed, STREAM_PHOTO_KNOTS, 50000 + s.id, 17);
    const cleared = .18 + .14 * split;
    const tertiary = cleared * Math.exp(-lag / 2);
    for (let j = 0; j < parts; j++) {
      const dig = parts > 1 && j === parts - 1;
      const compact = j === 2 ? tertiary : j === 1 ? secondary :
        1 - (parts >= 3 ? secondary : 0) - (parts === 4 ? tertiary : 0);
      const fraction = parts === 1 ? 1 : dig ? diffuse - wim : (1 - diffuse - local) * compact;
      const stars = parts === 1 ? 1 : dig ? 0 : parts < 4 ? compact :
        j === 2 ? cleared : (1 - cleared) * compact / (1 - tertiary);
      const lineLight = fNeb * fraction * (dig ? inDiffuse : inSmooth);
      const packetLight = lineLight + (1 - fNeb) * stars * loose;
      const kept = parts === 1 ? 1 : inRegions;
      if (!dig) ledger.mapped += lum * fNeb * fraction * (1 - unmapped) * kept;
      ledger.mappedStars += (showcase ? lum * (1 - fNeb) : lum) * stars * (1 - loose);
      const q = rate * share * fraction;
      const scatter = randF32(ctx.params.seed, STREAM_PHOTO_KNOTS, 50000 + s.id, j + 8);
      const clump = 2 ** ((j === 1 ? -.25 : -1.25) + 3.4 * scatter);
      const density = dig ? .2 : s.density * clump;
      record(q * (dig ? inDiffuse : inSmooth + (1 - unmapped) * kept), density, dig);
      const side = dig || !j ? 0 : j === 1 ? 1 : -1;
      const spacing = 2 + 10 * randF32(ctx.params.seed, STREAM_PHOTO_KNOTS, 50000 + s.id, j);
      const offset = side * 165 * Math.tanh(spacing * radius / 165);
      const direction = s.tangent + 3.5 * (randF32(ctx.params.seed, STREAM_PHOTO_KNOTS, 50000 + s.id, j + 4) - .5);
      const rise = 1.35 * offset * (randF32(ctx.params.seed, STREAM_PHOTO_KNOTS, 50000 + s.id, j + 12) - .5);
      const shape = randF32(ctx.params.seed, STREAM_PHOTO_KNOTS, 50000 + s.id, 20 + j);
      const stretch = dig ? (reynolds ? 1 : 1.6) : 1 + (j === 1 ? .72 : 1.10) * shape;
      const slope = rise / (radius + 15);
      const c = Math.cos(direction), sn = Math.sin(direction);
      const orientation = quatFromTangentAndNormal(c, sn, slope);
      const size = dig ? Math.hypot(shell, reynolds ? diffuseSigma * Math.sqrt(2 * Math.LN2) : 265 + 175 * shape) :
        j === 2 ? Math.hypot(12 + lag, .28 * radius) :
        Math.hypot(5, Math.sqrt(1 - 2 ** (-2 / 3)) * stromgrenPc(s.q * fraction, density));
      const packets = Math.floor(slots / parts) + Number(j < slots % parts);
      const spread = size / (pc * Math.sqrt(2 * Math.LN2));
      const extent = packets === 1 ? 0 : .85;
      const sx = spread * stretch * Math.sqrt(1 - extent ** 2 * (packets === 2 ? 1 : .5));
      const sy = spread / stretch * Math.sqrt(1 - extent ** 2 * (packets === 2 ? 0 : .5));
      for (let k = 0; k < packets; k++) {
        const theta = 2 * Math.PI * k / packets;
        const dx = extent * spread * stretch * Math.cos(theta) / Math.sqrt(1 + slope ** 2);
        const dy = extent * spread / stretch * Math.sin(theta);
        writer.emit({
          x: s.x + c * (offset / pc + dx) - sn * dy,
          y: s.y + sn * (offset / pc + dx) + c * dy,
          z: s.z + rise / pc + slope * dx, sx, sy, sz: dig ? (reynolds ? diffuseSigma : 85) / pc : spread / stretch,
          qx: orientation[0], qy: orientation[1], qz: orientation[2], qw: orientation[3],
          lum1e6Lsun: lum * packetLight / packets, u0: !dig && j === 2 ? 6 + Math.log10(s.ageMyr + lag) : logAge, u1: s.logZ,
          tauV0: 0, microDetail: dig || ctx.hii ? .1 : 2.85, dustOrNeb: packetLight ? lineLight / packetLight : 0,
          clsId: 2, component: SplatComponent.CLUMP, archetype: SplatArchetype.HII_NEBULA,
          isDustExtinction: false, seedId: 50000 + 4 * s.id + j + 4 * ranks * k,
        });
      }
    }
  }
  for (const [i, r] of regions.entries()) {
    const share = r.share * (r.diffuse ? inDiffuse : 1), q = share * rate;
    const volume = (Math.sqrt(2 * Math.PI) * r.sigma * pc * PC_CM) ** 3;
    const density = r.diffuse ? .2 : Math.sqrt(q / (ALPHA_B * volume));
    record(q, density, r.diffuse);
    writer.emit({
      x: r.x, y: r.y, z: r.z, sx: r.sigma, sy: r.sigma, sz: r.vertical,
      qx: 0, qy: 0, qz: 0, qw: 1, lum1e6Lsun: lineBudget * share,
      u0: 6.3, u1: 0, tauV0: 0, microDetail: 0, dustOrNeb: 1,
      clsId: 2, component: SplatComponent.CLUMP, archetype: SplatArchetype.HII_NEBULA,
      isDustExtinction: false, seedId: 50000 + 4 * ranks + i,
    });
  }
}
