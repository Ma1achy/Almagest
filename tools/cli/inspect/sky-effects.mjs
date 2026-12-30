import { count, finite, positive, ticks, vector } from './effect-numbers.mjs';

const within = x => finite(x) && x > 0 && x < 1;

export const skyEffects = {
  'galaxy-volume': (d, c) => !!d?.address && d.address === c.args?.[0] && vector(d.positionKpc) && d.positionKpc.every((x, i) => x === Number(c.args[i + 1])) &&
    positive(d.circularSpeedKmS) && positive(d.stellarMassMsun) && d.haloMassMsun > d.stellarMassMsun && finite(d.dustExtinctionPerKpc) && d.dustExtinctionPerKpc >= 0 &&
    vector(d.kExt) && d.kExt.every(positive) && vector(d.albedo) && d.albedo.every(within) && count(d.nebulaCount) && d.dustExtinctionPerKpc + ' of dust a kpc',
  'light-picture': d => ['pixels', 'tiles', 'passes', 'samples', 'primitiveCount', 'matterUploadedBytes'].every(key => count(d?.[key])) && positive(d.stride) &&
    ['pageLightMs', 'gatherMs', 'packMs', 'uploadMs'].every(key => finite(d[key]) && d[key] >= 0 && d.units?.[key] === 'ms') &&
    typeof d.exact === 'boolean' && typeof d.settled === 'boolean' && d.samples + ' samples in ' + d.tiles + ' tiles',
  'light-within': d => d?.thicknessM === 0.002 && d.packets === 4096 && positive(d.events) && vector(d.absorbed) &&
    d.absorbed.every((held, band) => Math.abs(held + [d.front, d.rear].reduce((sum, side) => sum + side.ballistic[band] + side.single[band] + side.multiple[band], 0) - 1) < 1e-6) &&
    'all light of ' + d.packets + ' packets thrown back, let through or held',
  optics: d => d?.thicknessM === 0.004 && d.angleDeg === 35 && d.index === 1.52 && within(d.surfaceReflectance) &&
    Math.abs(d.pathLengthM - d.thicknessM / Math.sqrt(1 - (Math.sin(d.angleDeg * Math.PI / 180) / d.index) ** 2)) < 1e-9 &&
    Math.abs(Math.sin(d.criticalAngleDeg * Math.PI / 180) * d.index - 1) < 1e-9 && vector(d.beamTransmittance) && d.beamTransmittance.every(within) &&
    d.units?.pathLengthM === 'm' && d.pathLengthM + ' m through the slab',
  camera: (d, c) => d?.focalLengthMm === 50 && d.sensorShortMm === 24 && positive(d.focalPx) &&
    positive(c.cameraBefore?.focalPx) && d.focalPx !== c.cameraBefore.focalPx && d.focalPx === c.camera?.focalPx &&
    d.fovYDeg === c.camera.fovYDeg && d.fovYDeg + ' degrees read back',
  gravity: d => vector(d?.pullMS2) && d.pullMS2[0] < 0 && finite(d.potentialM2S2) &&
    positive(d.darkDensityMsunPc3) && positive(d.enclosedDarkMassMsun) && d.pullMS2[0] + ' m/s² inward',
  guide: d => d?.layer === 'universe' && d.count === d.entries?.length && d.count > 0 &&
    d.entries.every(e => e.layer === 'universe' && e.id && e.title) && d.count + ' universe entries',
  holes: d => d?.holes?.length > 0 &&
    d.holes.every(h => h.address && positive(h.massKg) && positive(h.gravityRadiusM)) && d.holes.length + ' dated black holes',
  jets: (d, c) => !!d?.address && d.address === c.args?.[1] && !!d.domain && !!d.sourceKind &&
    positive(d.powerW) && positive(d.reachUnit) && count(d.tubeCount) &&
    count(d.pictureVolumes) && count(d.pictureSurfaces) && count(d.picturePoints) &&
    d.sourceKind + ', ' + d.powerW + ' W',
  journey: (d, c) => !!d?.journey?.from?.address && d.journey.from.address === c.args?.[1] &&
    d.journey.to?.address === c.args[2] && d.journey.pieces?.some(p => p.kind === 'coast') &&
    d.arrival?.address === d.journey.reference && d.arrival?.piece === 'coast' &&
    positive(d.arrival.outsideS) && positive(d.arrival.aboardS) && d.arrival.aboardS + ' s aboard',
  laid: d => d?.sampleAt?.distanceKpc === 0.05 && d.sampleAt.lum1e6LsunR === 1e-6 &&
    d.sampleAt.catalogueShare + d.sampleAt.proceduralShare === d.sampleAt.sum &&
    Math.abs(d.sampleAt.sum - 1) < 1e-9 && positive(d.catalogueCount) &&
    d.brightest?.length === 5 && d.catalogueCount + ' catalogue stars with conserved handover',
  'lens-ray': d => count(d?.massCount) && d.massCount <= 64 && count(d.steps) &&
    d.frequencyRatio === 1 && d.properSecondsPerRestSecond === 1 &&
    d.segments?.some(segment => vector(segment.atM) && vector(segment.direction)) && d.steps + ' ray steps',
  'long-lens': (d, c) => !!d?.address && d.address === c.args?.[1] && vector(d.observerPc) && vector(d.targetPc) &&
    positive(d.distanceM) && positive(d.lightTimeS) && positive(d.focalPx) && finite(d.f32ErrorPx) && d.f32ErrorPx >= 0 &&
    Array.isArray(d.stretches) && d.stretches.length > 0 && !!d.subject?.stage &&
    d.subject.stage + ', ' + d.f32ErrorPx + ' px error',
  map: (d, c) => !!d?.address && d.address === c.args?.[1] && d.marks?.length > 0 &&
    d.marks.every(m => m.address && m.name && finite(m.xPx) && finite(m.yPx)) && d.marks.length + ' projected marks',
  microlens: (d, c) => !!d?.address && d.address === c.args?.[1] && ticks(d.moment) && ticks(d.until) &&
    BigInt(d.until) > BigInt(d.moment) && Array.isArray(d.events) &&
    d.events.every(e => e.lens && e.source && ticks(e.peak)) && d.events.length + ' events in a dated interval',
  nebulae: (d, c) => !!d?.galaxy && d.galaxy === c.args?.[1] && ticks(d.momentTicks) &&
    positive(d.count) && positive(d.widthPc) && d.front?.source && d.source?.address && d.why && d.why,
  observe: d => Array.isArray(d) && d.length > 0 && d.every(g => g.id && g.label && positive(g.apertureM) &&
    positive(g.areaM2) && g.fieldDeg?.length === 2 && g.fieldDeg.every(positive) &&
    positive(g.longestS)) && d.length + ' instruments with measured optics',
  radiance: (d, c) => !!d?.address && d.address === c.args?.[1] && ticks(d.moment) &&
    vector(d.watts) && d.watts.every(w => w >= 0) && d.watts.some(positive) &&
    d.units?.watts === 'W' && d.watts.join('/') + ' W',
  route: d => ticks(d?.departs) && ticks(d.arrives) && BigInt(d.arrives) > BigInt(d.departs) &&
    positive(d.durationS) && positive(d.aboardS) && d.aboardS <= d.durationS &&
    Array.isArray(d.legs) && d.legs.length > 0 && d.legs.every(leg => leg.kind && leg.says && finite(leg.durationS)) &&
    d.legs.length + ' legs, ' + d.aboardS + ' s aboard',
  sight: (d, c) => !!d?.sight && d.sight === (c.args?.[0] ?? 'light-running') && !!d.words &&
    vector(d.wall?.centreMpc) && positive(d.wall.radiusMpc) && positive(d.wall.temperatureK) &&
    positive(d.wall.leftAtGyr) && ticks(d.wall.leftAt) &&
    d.sight + ', ' + Math.round(d.wall.radiusMpc) + ' Mpc wall',
  small: d => !!d?.address && [d.belts, d.rings, d.comets, d.wanderers].every(Array.isArray) &&
    d.wanderers.every(w => w.name && w.address && positive(w.distancePc)) &&
    [d.belts, d.rings, d.comets, d.wanderers].map(a => a.length).join('/') + ' belts/rings/comets/wanderers',
  'star-tree': d => Array.isArray(d) && d.length > 0 && d.length <= 5 &&
    d.every(s => s.address && vector(s.atPc) && Math.hypot(...s.atPc) <= 10 && positive(s.massSun)) && d.length + ' stars within 10 pc',
  stellar: d => d?.pairs?.some(pair => pair.kind === 'white dwarf' && pair.disc === 'outburst' &&
    positive(pair.rateKgS) && pair.throughKgS > pair.rateKgS && ticks(pair.nova?.next?.at)) && 'dated dwarf nova feeding and outburst',
};
