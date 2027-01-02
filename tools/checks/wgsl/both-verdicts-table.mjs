import { COUNTED, judged } from './laid-out-count.mjs';

const OLD_MS = 10_000;
const grown = (now, most) => COUNTED.filter(what => now[what] > most[what]).map(what => `${what} ${most[what]} to ${now[what]}${most[what] ? `, ${((now[what] / most[what] - 1) * 100).toFixed(1)} % more` : ''}`).join(' and ');

// source: OURS, a program that the list does not have yet is no larger and no slower for it, so that is told and not failed
export function bothVerdicts(chrome, counted, list) {
  const { larger, above, within, alone, most } = judged(list, counted), sets = { larger: new Set(larger), above: new Set(above), fresh: new Set([...within, ...alone]) };
  return [...chrome.matchAll(/^(FAIL )?(\S+) ((?:\w+ \+ )?\w+) (\d+)\/8 storage buffers (?:(slow|refused|built) after )?(\d+) ms/gm)].map(([, failed, name, entries, buffers, kind = 'built', ms]) => {
    const keys = entries.split(' + ').map(entry => `${name} ${entry}`), made = kind !== 'refused' && +buffers <= 8, one = what => Math.max(...keys.map(key => counted[key]?.[what] ?? 0));
    const fails = [...kind === 'built' ? [] : [kind], ...+buffers > 8 ? [`${buffers} storage buffers`] : [], ...failed && made && kind === 'built' ? ['failed in Chrome'] : [],
      ...keys.filter(key => sets.larger.has(key)).map(key => `${key.split(' ')[1]} larger than its list: ${grown(counted[key], list[key])}`),
      ...keys.filter(key => sets.above.has(key)).map(key => `${key.split(' ')[1]} new, and larger than all of its kind: ${grown(counted[key], most(key))}`)];
    const notes = [...keys.filter(key => !counted[key]).map(key => `${key.split(' ')[1]} not counted`), ...keys.filter(key => sets.fresh.has(key)).map(key => `${key.split(' ')[1]} not on the list yet`)];
    return { label: `${name} ${entries}`, ms: +ms, kind, instructions: one('instructions'), loops: one('loops'), old: made && +ms <= OLD_MS, now: !fails.length, why: [...fails, ...notes] };
  });
}
