import { displayedLight, findPatterns } from '../../../src/engine/render/views/light/pattern.dev.mjs';
import { findCuts } from '../../../src/engine/render/views/light/cuts.dev.mjs';
import { findSquares } from '../../../src/engine/render/views/light/squares.dev.mjs';
import { readPng } from '../png.mjs';

const say = ({ x, y, widthPx, heightPx, periodPx, strength, most }) =>
  `The light repeats every ${periodPx} pixels by ${strength.toFixed(1)} levels of 255, ${most.toFixed(1)} at most, at ${x} ${y}, ${widthPx} by ${heightPx} pixels.`;

const saySquare = ({ kind, x, y, widthPx, heightPx, around }) =>
  `A lone ${kind} square, ${widthPx} by ${heightPx} pixels at ${x} ${y}, with light of level ${around.toFixed(0)} of 255 around it.`;
const sayCut = ({ of, line, side, pieces, longPx, from, to }) =>
  `${pieces} black pieces end on ${of} ${line}, over ${longPx} pixels between ${from} and ${to}; the picture is whole ${side}.`;

function lightFaults(file) {
  const { w, h, ch, data } = readPng(file), light = displayedLight(data, ch, w, h);
  return { file, patterns: findPatterns(light), squares: findSquares(light), cuts: findCuts(light) };
}
const others = found => found.length > 1 ? ` There are ${found.length - 1} more such places in the picture.` : '';
function findingsOf({ file, patterns, squares, cuts }) {
  const next = 'inspect pattern ' + file;
  return [...patterns.length ? [{ severity: 'error', text: say(patterns[0]) + others(patterns) + ' Look for rays of unlike age or kind side by side.', value: patterns[0].strength, next }] : [],
    ...squares.length ? [{ severity: 'error', text: saySquare(squares[0]) + others(squares) + ' Look for places whose light has not come or was lost.', value: squares.length, next }] : [],
    ...cuts.length ? [{ severity: 'error', text: sayCut(cuts[0]) + others(cuts) + ' Look for passes that are cut there, such as the strips of the ground.', value: cuts[0].longPx, next }] : []];
}
export const patternFindings = file => findingsOf(lightFaults(file));
export function patternReport(files) {
  const pictures = files.map(lightFaults);
  return { rows: pictures.flatMap(({ file, patterns, squares, cuts }) => [...patterns.map(pattern => ({ file, fault: 'pattern', ...pattern })), ...squares.map(square => ({ file, fault: 'square', ...square })), ...cuts.map(cut => ({ file, fault: 'cut', ...cut }))]),
    units: { strength: 'levels of 255', most: 'levels of 255', around: 'levels of 255', periodPx: 'px', likeness: 'share', share: 'share' },
    summary: { pictures: pictures.length, refused: pictures.filter(({ patterns, squares, cuts }) => patterns.length + squares.length + cuts.length).length }, findings: pictures.flatMap(findingsOf) };
}
