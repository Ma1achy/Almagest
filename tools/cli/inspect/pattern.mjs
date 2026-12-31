import { displayedLight, findPatterns } from '../../../src/engine/render/views/light/pattern.mjs';
import { readPng } from '../png.mjs';

const say = ({ x, y, widthPx, heightPx, periodPx, strength, most }) =>
  `The light repeats every ${periodPx} pixels by ${strength.toFixed(1)} levels of 255, ${most.toFixed(1)} at most, at ${x} ${y}, ${widthPx} by ${heightPx} pixels.`;

export function patternsIn(file) {
  const { w, h, ch, data } = readPng(file);
  return findPatterns(displayedLight(data, ch, w, h));
}
export function patternFindings(file) {
  const found = patternsIn(file);
  if (!found.length) return [];
  const [worst] = found;
  return [{ severity: 'error', text: say(worst) + (found.length > 1 ? ` So do ${found.length - 1} other parts of the picture.` : '') + ' Look for rays of unlike age or kind side by side.', value: worst.strength, next: 'inspect pattern ' + file }];
}
export function patternReport(files) {
  const pictures = files.map(file => ({ file, patterns: patternsIn(file) }));
  return { rows: pictures.flatMap(({ file, patterns }) => patterns.map(pattern => ({ file, ...pattern }))), units: { strength: 'levels of 255', most: 'levels of 255', periodPx: 'px', likeness: 'share', share: 'share' },
    summary: { pictures: pictures.length, refused: pictures.filter(({ patterns }) => patterns.length).length }, findings: files.flatMap(patternFindings) };
}
