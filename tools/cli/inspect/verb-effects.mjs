import { builtEffects } from './built-effects.mjs';
import { diagnosticEffects } from './diagnostic-effects.mjs';
import { landEffects } from './land-effects.mjs';
import { skyEffects } from './sky-effects.mjs';
import { count, finite, positive, ticks } from './effect-numbers.mjs';

const list = Array.isArray;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const moved = d => d.before != null && d.after != null && !same(d.before, d.after);
const changedName = d => d.changes?.some(c => c.body === 'A' && c.field === 'name' && c.value === 'Home');
const rgb = a => a?.length === 3 && a.every(finite);
const dated = ({ date }) => Number.isSafeInteger(date) || ticks(date);
const overlayRows = d => list(d?.overlays) && new Set(d.overlays.map(row => row.name)).size === d.overlays.length &&
  d.overlays.every(row => row.name && row.label && row.shows && finite(row.strength) && row.strength >= 0 && row.strength <= 1 && typeof row.through === 'boolean');

const placed = text => /^-?\d+\/.+>/.test(text ?? '');
export const effects = {
  ...builtEffects,
  ...landEffects,
  ...diagnosticEffects,
  ...skyEffects,
  mcp: d => d.serverInfo.name === 'almagest' && ['open','do','look','read','help','job','close'].every(t => d.tools.some(x => x.name === t)) && d.tools.length + ' MCP tools',
  open: (d, c) => d.opened && c.width > 0 && c.width + ' px read from visit',
  close: (d, c) => d.closed && c.refused && 'state refused after close',
  help: d => d.verbs.some(v => v.name === 'view' && v.example) && 'view example',
  shots: d => Array.isArray(d?.shots) && d.shots.length > 0 &&
    new Set(d.shots.map(shot => shot.name)).size === d.shots.length &&
    d.shots.every(shot => shot.name && (shot.view === undefined || typeof shot.view === 'string' && shot.view !== 'bare') && shot.old &&
      (dated(shot) || shot.date === null && typeof shot.reason === 'string' && shot.reason.trim()) &&
      (shot.lensDeg === null || positive(shot.lensDeg) && shot.lensDeg < 180)) &&
    d.shots.some(shot => dated(shot) && shot.address && Number.isSafeInteger(shot.seed) && positive(shot.lensDeg) &&
      shot.eye?.spotDeg?.length === 2 && shot.eye.spotDeg.every(finite)) && d.shots.length + ' dated picture records',
  state: d => finite(d.seconds) && typeof d.held === 'boolean' && d.seconds + ' s, held ' + d.held,
  status: d => d?.systems && typeof d.systems === 'object' && count(d.systemCount) && d.light && typeof d.light.active === 'boolean' &&
    d.jobs && count(d.jobs.waiting) && count(d.jobs.running) && count(d.jobs.failed) &&
    d.bytes && count(d.bytes.chipBytes) && count(d.bytes.workerBytes) && list(d.faults) &&
    d.systemCount + ' active systems, ' + d.jobs.waiting + ' queued jobs, ' + d.faults.length + ' faults',
  where: (d, c) => d.address && c.units.seconds === 's' && positive(d.fovYDeg) && d.fovYDeg + ' degrees',
  seed: d => d.universe === 1 && Number.isSafeInteger(d.galaxy) && 'seed 1, galaxy ' + d.galaxy,
  time: (d, c) => d.after - d.before === 1 && c.seconds === d.after && d.before + ' to ' + d.after + ' s',
  speed: d => positive(d.beforeMs) && d.afterMs === 2 * d.beforeMs && 'speed doubled',
  debug: d => !d.before.axes && d.after.axes && 'axes on',
  fps: d => finite(d.pageMs) && d.pageMs >= 0 && d.pageMs + ' ms page time',
  turn: (d, c) => moved(d) && c.pose.azimuthDeg === d.after.azimuthDeg && d.before.azimuthDeg !== d.after.azimuthDeg && c.pose.azimuthDeg + ' degrees azimuth',
  lens: (d, c) => moved(d) && c.pose.zoom === d.after.zoom && d.before.zoom !== d.after.zoom && c.pose.zoom + ' zoom',
  tp: (d, c) => moved(d) && same(c.pose.flyPos, [1,2,3]) && 'position 1 2 3 ' + d.unit,
  orbit: (d, c) => moved(d) && d.after === 'orbit' && c.pose.mode === 'orbit' && 'orbit mode',
  set: (d, c) => d.unit === 'degrees' && moved(d) && d.after === 40 && c.pose.fovYDeg === 40 && '40 degrees read back',
  read: (d, c) => positive(d) && d === c.width && d + ' px',
  check: (d, c) => d.pass && positive(d.actual) && d.actual === c.width && d.actual + ' px > 0',
  frame: (d, c) => c.units.frameMs === 'ms' && finite(d.numbers.workerMs) && d.numbers.workerMs + ' worker ms',
  lod: d => count(d.visitedCells) && Object.values(d.levels).some(positive) && d.visitedCells + ' cells visited',
  without: d => list(d.after) && d.after.length > 0 && !d.before.without.length && d.after.join(' and ') + ' left out',
  views: d => d.some(v => v.id === 'patches') && d.length + ' views including patches',
  view: (d, c) => moved(d) && d.after === 'patches' && c.view === d.after && 'patches read back',
  overlay: (d, c) => overlayRows(d) && same(d.overlays, c.overlays) &&
    d.overlays.some(row => row.name === 'star-marks' && row.strength === .5 && !row.through) && 'star marks at half strength read back',
  overlays: d => overlayRows(d) && d.overlays.some(row => row.name === 'star-marks') && d.overlays.length + ' overlays with strength and depth',
  maps: (d, c) => !!d?.address && d.address === c.args?.[0] && ticks(d.moment) && list(d.maps) && d.maps.length > 0 &&
    d.maps.every(row => row.id && row.name && typeof row.unit === 'string') &&
    list(d.missing) && d.missing.every(fault => fault.kind) && d.maps.length + ' addressed maps and fields with units',
  shader: d => d.kernels.some(k => k.length) && d.kernels.length + ' kernels',
  plugs: d => d.some(p => p.id === 'catalogue-hunt' && p.on) && d.length + ' plugs including hunt',
  joined: d => positive(d.summary.systems) && d.summary.faces === d.faces.length && d.faces.some(row => row.giver && row.readers.length) && d.summary.faces + ' faces with readers or named gaps',
  census: d => positive(d.summary.surveyed) && d.counts.reduce((sum, row) => sum + row.count, 0) === d.summary.surveyed &&
    d.counts.every(row => row.examples.every(example => example.address && example.next)) && d.summary.surveyed + ' generated worlds counted',
  late: d => d.state === 'stopped' && d.questions.some(row => row.command === 'where' && row.elapsedMs >= 0 && positive(row.requestBytes) && positive(row.answerBytes)) && 'page question timed in ms and UTF-8 bytes',
  beside: d => d.panels.map(panel => panel.label).join(' ') === 'OLD NEW' && positive(d.widthPx) && d.scales.every(row => finite(row.formRms)) && d.scales.length + ' image scales measured',
  'join-check': d => count(d.summary.touched) && count(d.summary.newFailures) && d.startup.before.mcpTools > 0 && d.startup.after.mcpTools > 0 && d.summary.touched + ' touched files checked against the base',
  doctor: d => d.checks.some(c => c.of === 'graphics' && c.state === 'healthy') && d.checks.length + ' checks',
  face: d => d.from === 'world-climate' && d.readings.length > 0 && d.readings.every(r => r.path && 'unit' in r) && d.readings.length + ' readings of a face',
  flight: d => list(d.recordings) && d.recording === false && d.recordings.length + ' recordings',
  crowds: d => positive(d.counts?.sentInstances) && d.counts.drawnInstances + d.counts.hiddenInstances === d.counts.sentInstances && d.counts.sentInstances + ' instances counted',
  'chip-memory': d => positive(d.budget?.totalBytes) && d.budget.totalBytes + ' bytes in the budget',
  'why-late': d => d.jobs.every(j => finite(j.waitedS) && j.waitedS >= 0) && d.jobs.length + ' waits in seconds',
  ahead: d => list(d?.makers) && d.makers.every(r => r.maker && count(r.made) && finite(r.ms) && r.ms >= 0 &&
    count(r.bytes) && count(r.hits) && count(r.guesses) && count(r.used)) &&
    finite(d.latePxS) && d.latePxS >= 0 && count(d.hits) && count(d.guesses) && count(d.used) &&
    (d.hitShare === null || finite(d.hitShare) && d.hitShare >= 0 && d.hitShare <= 1) &&
    (d.usedShare === null || finite(d.usedShare) && d.usedShare >= 0 && d.usedShare <= 1) &&
    d.makers.length + ' makers, ' + d.latePxS + ' px·s late',
  arrival: d => finite(d.sinceMs) && list(d.rows) && d.rows.every(r => r.maker && count(r.asked) && count(r.done) && finite(r.workMs) && finite(r.firstAskedMs)) && d.rows.length + ' kinds of pieces timed',
  pops: d => d?.passed === true && list(d.checks) && d.checks.length > 0 &&
    d.checks.every(r => r.name && r.caught === true && finite(r.size) && r.size >= 0) &&
    d.units?.size === 'px-or-ratio' && d.checks.length + ' planted pop checks caught',
  stalls: d => d.units === 'ms since the page opened' && d.lines.length > 1 && d.lines.every(line => typeof line === 'string' && line) && d.lines.length + ' lines of what held the threads',
  spikes: d => positive(d.overMs) && count(d.frames) && d.frames + ' frames checked against ' + d.overMs + ' ms',
  what: d => same(d.at,[160,120]) && d.hit?.address && positive(d.hit.depthM) && d.hit.depthM + ' m deep',
  facts: d => !!d.address && !!d.name?.full && !!d.name.name && d.numbers.length > 0 &&
    d.numbers.every(n => finite(n.value) && n.unit) && d.numbers.length + ' facts with units',
  why: d => list(d.steps) && d.steps.length > 0 && d.steps.every(s => s.stage && s.address && typeof s.moment === 'string' &&
    (s.fault || s.numbers.every(n => finite(n.value)))) && d.steps.length + ' dated causes',
  find: (d, c) => !!c.from && !!c.to && same(c.from, c.to) && d.matches.some(m => m.address === c.args?.[1]) &&
    d.marks.length === d.matches.length &&
    d.matches.every((item, index) => item.address === d.marks[index]?.address && item.name.name === d.marks[index].label) && d.marks.length + ' marks without travel',
  picture: d => d.link.startsWith('#save=') && d.chars === d.link.length && count(d.changesCount) && d.chars + ' characters carrying a place',
  history: d => d.dates.length > 0 && d.dates.every(e => e.what && e.why && finite(e.fromNowGyr)) && d.dates.length + ' dated causes',
  'first-light': d => positive(d.radiusMpc) && positive(d.observedTemperatureK) && d.radiusMpc + ' Mpc to first light',
  recipe: d => d.seed === 1 && positive(d.numbers?.hubbleOver100) && positive(d.ageGyr) &&
    d.rows?.some(row => row.system && row.unit && finite(row.value)) && d.rows.length + ' recipe settings',
  spectrum: d => d.bands.length === 1 && d.bands[0].bandId === 'microwave' && positive(d.bands[0].totalWatts) &&
    d.sumAcrossBandsWatts === d.bands[0].totalWatts && d.sumAcrossBandsWatts + ' W in one band',
  surface: d => list(d) && d.length > 40 && d.every(v => v.id && v.label && v.unit) &&
    d.some(view => view.id === 'base-colour' && view.sentence) && d.length + ' surface views with units',
  things: (d, c) => list(d) && d.length > 0 && d.length <= Number(c.args?.[6]) &&
    d.every(thing => thing.address && thing.kind && finite(thing.heightM)) && d.length + ' placed things',
  until: d => d.holds && finite(d.seconds) && d.trail.length && d.seconds + ' s to hold',
  dump: (d, c) => c.units.density === 'ratio' && d.rows.length === 9 && d.rows.every(r => r.length === 1 && finite(r[0])) && '9 density ratios',
  hunt: (d, c) => d.state === 'done' && d.checked === 1 && d.matches[0]?.address && positive(d.matches[0].facts.worstRatio) &&
    same(c.from,c.to) && 'same pose, density gap ' + d.matches[0].facts.worstRatio,
  pixel: (d, c) => d.x === 160 && d.y === 120 && (c.on === 'twin' ?
    c.units.depthM === 'm' && d.candidates.some(p => positive(p.depthM) && p.address) && d.candidates.length + ' projections in m' :
    rgb(d.screenRgb8) && rgb(d.differenceRgb8) && d.differenceRgb8.every((v,i) => Math.abs(v) <= 1 && Math.abs(d.screenRgb8[i] - d.parts.reduce((s,p) => s+p.sent[i],0) - v) < 1e-6) && 'RGB error ' + d.differenceRgb8.join(' ')),
  stop: (d, c) => d.held && c.held && 'held frame ' + d.frame,
  passes: d => d.passes.some(p => p.name === 'ask') && d.passes.some(p => p.name === 'choose') && d.passes.length + ' passes',
  step: (d, c) => d.cursor === c.cursor && d.cursor === 1 && d.pass.name === 'choose' && 'advanced to choose',
  run: (d, c) => d.changed && d.held === false && c.held === false && 'released frame',
  stats: d => Object.values(d.metrics).some(m => m.n > 0 && finite(m.median)) && 'median of recorded samples',
  diff: d => d.rows.some(r => finite(r.delta) && r.delta === r.after - r.before) && 'recomputed difference',
  compare: d => d.changes?.length && d.changes.length + ' changes',
  watch: d => d.rows.length === 10 && new Set(d.rows.map(r => r.index)).size === 10 && d.rows.every(r => Object.values(r.values).some(finite)) && '10 distinct samples',
  survey: d => d.rows.length === 2 && d.rows.every(r => r.bodies >= r.stars && positive(r.stars)) && '2 populated systems',
  gen: d => d.address === 'system:42' && d.steps.some(s => s.causes?.seed === 42) && d.steps.length + ' steps from seed 42',
  records: d => d.id !== 'building:alpine-loft' && d.bases.some(b => b.id === 'building:alpine-loft') && 'variant retains its base',
  sound: d => d.sounds.some(s => s.id && Object.keys(s.causes).length) && d.sounds.length + ' sounds with causes',
  way: d => d.bases.some(b => b.moves.land) && d.bases.length + ' travel bases',
  physics: d => d.momentSeconds === 2 && finite(d.errorM) && d.errorM + ' m error at 2 s',
  particles: d => d.inspection.number === '81234' && finite(d.inspection.ageS) && d.inspection.ageS + ' s old',
  ages: d => positive(d.ageGyr) && d.ageGyr + ' Gyr',
  deep: d => d.id === 'earth' && positive(d.massKg) && d.massKg + ' kg',
  'galaxy-laws': d => d.radiusKpc === 8.2 && d.azimuthRad === 0 && '8.2 kpc at 0 radians',
  bodies: d => d.summary.speciesId === 'common-frog' && d.summary.id !== d.summary.speciesId && 'individual from chosen base',
  'star-life': d => positive(d.radiusM) && d.diameterM === 2 * d.radiusM && d.diameterM + ' m diameter',
  births: d => d.address === 'system:79' && d.reasons.length && d.reasons.length + ' reasons for system 79',
  stuff: d => d.id === 'steel' && positive(d.massShares.Fe) && d.massShares.Fe + ' iron mass fraction',
  universes: d => d.universes.some(u => u.here && u.seed === 1) && 'visiting seed 1',
  expect: (d, c) => d.expected?.startsWith(c.args[0]) && placed(c.args[0]) && 'heard ' + d.expected,
  go: (d, c) => moved(d) && c.pose.body && d.bodies.includes(c.pose.body) && 'body reached',
  near: d => d.some(b => b.kind === 'star') && d.length + ' bodies',
  happenings: d => d.address && d.kinds.some(Boolean) && d.kinds.length + ' event kinds',
  change: (d, c) => d.path === 'A.name' && d.value === 'Home' && changedName(c.history) && 'name in change list',
  changes: d => changedName(d) && 'name change on body A',
  undo: (d, c) => !changedName(d) && c.wasChanged && !changedName(c.history) && 'name removed',
  redo: (d, c) => changedName(d) && !c.wasChanged && changedName(c.history) && 'name restored',
  belts: d => [d.rings,d.comets,d.belts].every(list) && [d.rings,d.comets,d.belts].map(a => a.length).join('/') + ' rings/comets/belts',
  water: d => list(d.worlds) && d.worlds.every(w => w.id || w.body) && d.worlds.length + ' worlds with water',
  weather: d => d.body && positive(d.temperatureK) && d.temperatureK + ' K',
  climate: d => d.body && positive(d.annualMeanKelvin) && d.annualMeanKelvin + ' K annual mean',
  life: d => ['producer','eater','hunter','decomposer'].every(role => finite(d.energyWm2[role]) && d.energyWm2[role] >= 0) && d.kinds.every(k => finite(k.perKm2)) && d.energyWm2.producer + ' W per square metre from producers',
  minerals: d => d.body && Object.values(d.minerals).every(positive) && Math.abs(Object.values(d.minerals).reduce((s,v) => s+v,0)-1) < 1e-6 && Object.keys(d.minerals).length + ' mineral shares sum to one',
  walk: d => d.walking && d.body && 'on foot on a body',
  copy: d => positive(d.copied) && d.copied + ' lines copied',
  export: d => positive(d.lines) && d.text.length > 0 && d.lines + ' lines of text',
  clear: d => positive(d.cleared) && d.cleared + ' lines removed',
  page: d => d.controls.length > 0 && d.controls.length + ' controls',
  see: (d, c) => c.png && positive(d.width) && d.width + ' px captured',
  hand: (d, c) => d.did === 'press Fill' && c.debug.fill === true && 'fill read back on after the press',
  faults: d => list(d.faults) && !d.faults.length && positive(d.sizes.reduce((s,r) => s+r.pressed,0)) && 'controls pressed without faults',
  stamp: d => d.rows.length && d.rows.every(r => r.length === 3 && r.every(finite)) && d.rows.length + ' clock rows',
  buffer: d => d.rows.length > 0 && d.rows.length <= 4 && d.rows.length + ' buffer rows',
  texture: d => d.some(t => positive(t.width) && positive(t.height)) && d.length + ' textures with dimensions',
  profile: (d, c) => c.png && d.trace && positive(d.width) && d.width + ' px profile read back',
  look: (d, c) => c.png && 'PNG read back',
  film: (d, c) => c.png && d.state === 'done' && 'completed strip read back',
  sheet: (d, c) => c.html && 'printable HTML read back',
  record: (d, c) => d.agrees && positive(d.frames) && c.movie && d.frames + ' frames checked against the clock',
  bench: d => d.routes.length && d.motions.length && d.routes.length + ' routes',
  proof: d => d.rows.length && d.rows.every(r => r.verdict === 'holds' && r.evidence) && d.rows.length + ' proofs hold',
};
