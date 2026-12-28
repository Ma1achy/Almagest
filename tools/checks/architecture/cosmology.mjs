export const COSMOLOGY_SAYS = {
  cosmology: 'Read the expansion, distances, growth and densities from src/core/physics/cosmology. Pass the answers to shaders, Rust and study tools.',
};

const number = /(?<![\w.])(?:67\.(?:4|66)0*|2997\.92458|9\.77792|2\.775\d*e\+?11|277\.5(?:36627)?|0?\.(?:6766|3111|30966))(?:_?f(?:32|64)?)?(?![\w.])/gi;
const matter = /\b(?:om(?:0|ega_?m(?:atter)?0?)?|matter(?:share)?|rho_?m|o_m)\b/i;
const vacuum = /\b(?:ol|o_l|omega_?(?:l|lambda|de)0?|lambda|vacuum|dark_?energy|ode0)\b/i;
const power = /(?:\*\*|\^|pow[if]?\s*\(|whole\s*\()[^;+]{0,65}?\b[34](?:\.0*)?\b|\b(\w+)\s*\*\s*\1\s*\*\s*\1\b|\b(?:a|u|zp|zp1|invA)[34]\b/i;
const fixed = /(?<![\d.])0?\.30*(?:f(?:32|64)?)?\s*\/\s*0?\.70*\b/;
const pair = /(?<![\d.])0?\.30*\b[^;]{0,100}?(?<![\d.])0?\.70*\b|(?<![\d.])0?\.70*\b[^;]{0,100}?(?<![\d.])0?\.30*\b/;
const root = /\bsqrt\b|\b(?:pow|powf)\b.*(?:0?\.5|1\s*\/\s*2)|\*\*\s*\(?-?0?\.5/;
const integral = /\b(?:quad|simpson|trapz|integrate|integral|comoving|friedmann|hubble|expansion|inverseE)\b/i;

const fixedSum = /(?<![\d.])0?\.30*\s*\*[^;]{1,80}?\+\s*0?\.70*\b|(?<![\d.])0?\.70*\s*\+\s*0?\.30*\s*\*[^;]{1,80}/;
const indexed = /\b(\w+)\[\d+\]\s*[*\/]\s*\(?\b(?:a|zp1|a2|a3|1\s*\+\s*z)\b(?!\[)[^;]{0,35}\+\s*\1\[\d+\]\s*[*\/]/;

function violation(code) {
  const fit = /\b4(?:\.0*)?\s*\/\s*7(?:\.0*)?\b/.test(code) && (/\/\s*70\b/.test(code) || matter.test(code));
  const growth = /\b(?:growth|growthRate|om|omega_?m|matterShare|matter)\b(?!\.(?!pow))[^;]{0,70}?(?:pow|\*\*|\^)/i;
  const base = /\bpowf?\s*\(\s*(?:\w+\.)?(?:om|omega_?m|matterShare|matter)\b(?!\.)/i;
  const index = /(?:pow|\*\*|\^)[^;]{0,65}(?:0?\.55\b|6\s*\/\s*11)/i;
  if (fit || (growth.test(code) || base.test(code)) && index.test(code)) return 'growth fit';
  const sum = code.match(fixedSum)?.[0];
  if (matter.test(code) && /\b(?:om|omega_?m|matterShare)\s*(?::\s*\w+)?\s*[=:]\s*0?\.30*(?:f(?:32|64)?)?\b/i.test(code)) return 'fixed matter share';
  if (vacuum.test(code) && /\b(?:ol|omega_?(?:l|lambda)|vacuum)\s*(?::\s*\w+)?\s*[=:]\s*0?\.70*(?:f(?:32|64)?)?\b/i.test(code)) return 'fixed vacuum share';
  if (fixed.test(code) || pair.test(code) && (matter.test(code) && vacuum.test(code) || sum && (power.test(sum) || /\b(?:a|z|zp1|a3|invA)\b/.test(sum) && root.test(code)))) return 'fixed matter and vacuum shares';
  if (indexed.test(code) && root.test(code) && /\b(?:a|z|zp1|a2|a3)\b/.test(code)) return 'Friedmann sum';
  if (matter.test(code) && /\+(?!=)/.test(code) && (power.test(code) || vacuum.test(code))
      && (root.test(code) || integral.test(code) || vacuum.test(code) && power.test(code))) return 'Friedmann sum';
}

export function cosmologyPlaces(files) {
  const faults = [];
  for (const [file, source] of files) {
    if (file === 'tools/checks/architecture/cosmology.mjs' || file.startsWith('src/core/physics/cosmology/') || !/\.(?:[cm]?[jt]s|rs|wgsl|py)$/.test(file)) continue;
    const clean = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g,
      text => text.replace(/[^\n]/g, ' ')).replace(/(?<=\d)_(?=\d)/g, '');
    const add = (line, what) => faults.push({ rule: 'cosmology', file, line, what, key: file + ': ' + what });
    for (const match of clean.matchAll(number)) add(clean.slice(0, match.index).split('\n').length, 'constant ' + match[0]);
    if (!/sqrt|pow|omega|\*\*|\.[37]0*(?:f(?:32|64)?)?\b|\b4(?:\.0*)?\s*\/|\+=|integr|quad|simpson/i.test(clean)) continue;
    const lines = clean.split('\n');
    let previous = '';
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const code = previous + ' ' + line;
      const fault = violation(code);
      if (fault) add(i + 1, fault);
      const continued = /[+*/(,=\-]$/.test(line) || /^\s*[+*/]/.test(lines[i + 1] ?? '');
      previous = !fault && continued ? code.slice(-500) : '';
    }
  }
  return faults;
}
