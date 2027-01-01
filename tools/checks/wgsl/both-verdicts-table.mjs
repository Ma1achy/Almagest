const OLD_MS = 10_000;

export function bothVerdicts(chrome, laid, list) {
  const grown = new Set([...laid.matchAll(/^FAIL (\S+ \w+):/gm)].map(([, key]) => key));
  return [...chrome.matchAll(/^(FAIL )?(\S+) ((?:\w+ \+ )?\w+) (\d+)\/8 storage buffers (?:(slow|refused|built) after )?(\d+) ms/gm)].map(([, failed, name, entries, buffers, kind = 'built', ms]) => {
    const keys = entries.split(' + ').map(entry => `${name} ${entry}`), own = what => Math.max(...keys.map(key => list[key]?.[what] ?? 0)), made = kind !== 'refused' && +buffers <= 8;
    return { label: `${name} ${entries}`, ms: +ms, kind, instructions: own('instructions'), loops: own('loops'), old: made && +ms <= OLD_MS, now: !failed && made && !keys.some(key => grown.has(key)) };
  });
}
