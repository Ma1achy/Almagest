import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { displayedLight, findPatterns } from '../../../src/engine/render/views/light/pattern.dev.mjs';
import { findCuts } from '../../../src/engine/render/views/light/cuts.dev.mjs';
import { findSquares } from '../../../src/engine/render/views/light/squares.dev.mjs';
import { findHoles } from '../../../src/engine/render/views/light/saved/holes.dev.mjs';
import { findBands, findSteps } from '../../../src/engine/render/views/light/saved/steps.dev.mjs';
import { findDark, shareOfThings } from '../../../src/engine/render/views/light/kinds/dark.dev.mjs';
import { readPng } from '../png.mjs';
import { readKinds } from './kinds-file.mjs';
import { visitOf } from './visit-log.mjs';

// source: session/flight/shots.json and the coordinator's fixed planet views, and which of them have a sea in sight
const VIEWS = { 'moon-globe': {}, 'w-europa-ridges': {}, 'mars-ground': {}, 'bone-orbit': { sea: true, air: true } };
// source: OURS, the repeats of light came at the fifth round of a standing eye and not before
const ROUNDS_TELLING = 5;
// source: ESTIMATE, the same fault lies within so many pixels of where it lay, and is larger when it has grown by half
const SAME_PX = 48, GROWN = 1.5;

const isPicture = name => name.endsWith('.png') && !name.endsWith('.kinds.png');
export function viewOf(file) {
  const name = basename(file, '.png');
  return Object.keys(VIEWS).find(view => name.includes(view)) ?? name.replace(/-[0-9a-f]{9}(?=-|$)/g, '').replace(/-\d+x\d+|-\d{4,}$/g, '');
}
const within = (a, b) => a.x < b.x + b.widthPx && b.x < a.x + a.widthPx && a.y < b.y + b.heightPx && b.y < a.y + a.heightPx;
const middle = ({ x, y, widthPx, heightPx }) => [x + widthPx / 2, y + heightPx / 2];
const fault = (name, place, size, unit, more = '') => ({ fault: name, x: Math.round(place.x), y: Math.round(place.y), at: middle(place), size: +size.toFixed(1), unit, more });

// source: ESTIMATE, a step or a band that lies on a thing for a fifth of its place is the thing's own
const THINGS_OWN = .2;
function inPicture(file, due) {
  const { w, h, ch, data } = readPng(file), light = displayedLight(data, ch, w, h), repeats = findPatterns(light), kinds = readKinds(file, w, h);
  const open = place => !kinds || shareOfThings(place, kinds, w) < THINGS_OWN, dark = kinds ? findDark(light, kinds, due) : [], told = place => dark.some(piece => within(piece, place));
  const first = (all, tell) => all.length ? [tell(all[0], all.length > 1 ? `and ${all.length - 1} more` : '')] : [];
  return [
    ...first(repeats, (one, more) => fault(`light repeats every ${one.periodPx} px`, one, one.most, 'levels', more)),
    ...dark.map(one => fault(one.of, one, one.areaPx, 'px of area')),
    ...findSquares(light).filter(one => !told(one)).map(one => fault(`lone ${one.kind} square`, one, Math.max(one.widthPx, one.heightPx), 'px')),
    ...findCuts(light).map(cut => fault(`black pieces end on ${cut.of} ${cut.line}`, cut.of === 'row' ? { x: cut.from, y: cut.line, widthPx: cut.to - cut.from, heightPx: 1 } : { x: cut.line, y: cut.from, widthPx: 1, heightPx: cut.to - cut.from }, cut.longPx, 'px', cut.pieces + ' pieces')),
    ...findHoles(light).filter(one => !told(one) && open(one)).map(one => fault(one.sides ? 'black hole with straight sides' : 'large black piece inside lit ground', one, one.areaPx, 'px of area')),
    ...first(findBands(light).filter(band => open(band) && !repeats.some(repeat => within(repeat, band))), (one, more) => fault('light goes in flat bands', one, one.levels, 'levels', more)),
    ...findSteps(light).filter(open).slice(0, 5).map(one => fault('straight step of light', one, one.longPx, 'px', one.levels.toFixed(0) + ' levels')),
  ];
}

const told = (name, size, unit, more = '') => ({ fault: name, size, unit, more });
export function inStatus(said, due) {
  if (!said) return [];
  const { status, pixels, lost, endedEarly } = said, out = [];
  if (lost) out.push(told('the eye did not come to the place', 1, '', lost.slice(0, 90)));
  if (status?.refused?.count) out.push(told('refused by the chip', status.refused.count, 'things', String(status.refused.said?.[0] ?? '').slice(0, 90)));
  for (const { part, says } of Array.isArray(status?.lacks) ? status.lacks : []) out.push(told('laid without ' + part, 1, '', String(says).slice(0, 90)));
  const { pixels: unshaded, last } = status?.groundUnshaded ?? {};
  if (unshaded) out.push(told('ground without a hit', unshaded, 'px', 'one at ' + last.join(' ')));
  if (due?.sea) {
    const water = status?.waterTriangles, asked = pixels, dry = asked.filter(pixel => pixel.waterTriangle === null);
    if (water && !(water.chosen ?? water)) out.push(told('sea is due and none was chosen', 0, 'triangles'));
    else if (water?.laid === 0) out.push(told('sea is due and none was laid', 0, 'triangles', water.chosen + ' chosen'));
    else if (asked.length >= 3 && dry.length === asked.length) out.push(told('sea is due and no pixel asked has any', asked.length, 'px asked', water?.chosen !== undefined ? water.chosen + ' triangles chosen' : ''));
  }
  if (endedEarly) out.push(told('the visit was stopped after this picture', 1, '', endedEarly.slice(0, 90)));
  return out;
}

export function lateNote(said) {
  const waits = said?.late?.count ?? said?.frame?.late;
  return waits ? [`late when taken: ${waits}${said.late?.what?.[0] ? ', first ' + String(said.late.what[0]).slice(0, 90) : ''}`] : [];
}

// source: OURS, two values of a held exposure are one within the rounding of a 32-bit float
const SAME_EXPOSURE = 1e-5;
// source: 59795afef, before the status named the picture only plain light could be held
const pictureOf = ({ status, light }) => status.picture ?? (status.exposure === 'held' || light === 'plain' ? 'plain' : light && 'look');
/** Whether a change of brightness between two pictures is the scene's own, or that of their metering. */
export function exposureNote(now, before) {
  if (!now?.status || !before?.status) return [];
  const same = 'same exposure as the earlier picture: a change of brightness is the scene\'s own';
  const [a, b] = [now, before].map(said => ({ picture: pictureOf(said), held: said.status.exposure === 'held', hold: said.status.hold, wm2Sr: said.status.referenceWm2Sr }));
  if (a.picture && a.picture === b.picture && a.hold && String(a.hold) === String(b.hold)) return [same];
  // source: src/engine/render/picture/verb.ts, what holds a look is its black, white, stretch and the light of its world, and no one exposure
  if (a.picture === 'look' || b.picture === 'look') return [`${a.hold && b.hold ? 'shown by another measure of the look' : 'metered by the look, exposure not known'}: brightness cannot be compared with the earlier picture`];
  if (!a.picture || !b.picture) return ['the log does not say how the light was metered: brightness cannot be compared with the earlier picture'];
  if (!(a.wm2Sr > 0 && b.wm2Sr > 0)) return ['no exposure in the status: brightness cannot be compared with the earlier picture'];
  const stops = Math.log2(a.wm2Sr / b.wm2Sr);
  if (Math.abs(a.wm2Sr / b.wm2Sr - 1) < SAME_EXPOSURE) return [same];
  return [`shown ${Math.abs(stops).toFixed(2)} stops ${stops > 0 ? 'darker' : 'brighter'} than the earlier picture by ${a.held && b.held ? 'two held exposures' : 'its metering'}`];
}

const alike = name => name.replace(/\d+/g, '');
function against(now, before) {
  return now.map(one => {
    const same = before.filter(old => alike(old.fault) === alike(one.fault) && (!one.at || Math.hypot(old.at[0] - one.at[0], old.at[1] - one.at[1]) < SAME_PX));
    const most = Math.max(0, ...same.map(({ size }) => size));
    return { ...one, is: !same.length ? 'new' : one.size > GROWN * most ? 'old, larger' : 'old' };
  });
}

function earlierOf(file, before) {
  if (!before) return undefined;
  if (!statSync(before).isDirectory()) return before;
  const view = viewOf(file), takenMs = statSync(file).mtimeMs;
  return readdirSync(before).filter(name => isPicture(name) && viewOf(name) === view).map(name => join(before, name))
    .filter(one => resolve(one) !== resolve(file) && statSync(one).mtimeMs < takenMs).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
}

export function judgePictures(files, { before } = {}) {
  const rows = [], notes = [], findings = [];
  for (const file of files) {
    const view = viewOf(file), due = VIEWS[view], said = visitOf(file), earlier = earlierOf(file, before);
    let all = [...inPicture(file, due), ...inStatus(said, due)];
    const earlierSaid = earlier && visitOf(earlier);
    if (earlier) all = against(all, [...inPicture(earlier, due), ...inStatus(earlierSaid, due)]);
    rows.push(...all.map(({ at: _, ...one }) => ({ view, ...one, file })));
    if (!said) notes.push(view + ': no log of the visit beside this picture, judged by the picture alone');
    else if (said.status?.rounds < ROUNDS_TELLING) notes.push(`${view}: taken at round ${said.status.rounds} of the light, and repeats come from round ${ROUNDS_TELLING} on`);
    notes.push(...lateNote(said).map(note => view + ': ' + note));
    notes.push(...exposureNote(said, earlierSaid).map(note => view + ': ' + note));
    if (before && !earlier) notes.push(view + ': no earlier picture of this view');
    if (all.length) findings.push({ severity: 'error', text: `${view}: ${all.length} faults, the first is ${all[0].fault}`, value: all.length });
  }
  const missing = Object.keys(VIEWS).filter(view => !files.some(file => viewOf(file) === view));
  if (missing.length) notes.push('Not among these pictures: ' + missing.join(', '));
  const line = ({ view, fault: name, x, y, size, unit, more, is }) => [view, name, x === undefined ? 'by the status' : `at ${x} ${y}`, `${size} ${unit}`.trim(), more, is].filter(Boolean).join(' | ');
  return { rows, units: { x: 'px', y: 'px' }, summary: { pictures: files.length, faults: rows.length, silent: files.length - findings.length, ...before && { new: rows.filter(({ is }) => is === 'new').length } }, findings, notes, lines: [...rows.map(line), ...notes] };
}

export function pictureFiles(args) {
  return args.flatMap(arg => existsSync(arg) && statSync(arg).isDirectory() ? readdirSync(arg).filter(name => isPicture(name) && viewOf(name) in VIEWS).map(name => join(arg, name)) : [arg]);
}
