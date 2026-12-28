export const LIGHT_LAW_SAYS = {
  srgb: 'sRGB transfer and Rec.709 luminance live in one home. Import src/engine/render/shaders/srgb.wgsl in WGSL or src/core/physics/light/srgb.twin.ts in TypeScript.',
  phase: 'Henyey-Greenstein and Cornette-Shanks phase laws live in one home. Import src/engine/render/shaders/phase.wgsl in WGSL or src/core/physics/light/phase.twin.ts in TypeScript.',
};

const SRGB_TRANSFER = /(?<![\w.])(?:0?\.0031308|0?\.04045)(?![\w.])/;
const REC709_TRIPLE = /(?<![\w.])0?\.2126\d*[^;\n]{0,40}0?\.715[12]\d*[^;\n]{0,40}0?\.072[12]\d*/;
const PHASE_HG_DENOM = /1(?:\.0*)?\s*\+\s*(\w+)\s*\*\s*\1\s*-\s*2(?:\.0*)?\s*\*\s*\1\s*\*/;
const PHASE_APPROX = /(?<![\w.])(?:0?\.0796|0?\.1194)(?![\w.])/;

const stripComments = (source) => source.replace(
  /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g,
  text => text.replace(/[^\n]/g, ' '),
);

export function lightLawPlaces(files) {
  const faults = [];
  for (const [file, source] of files) {
    if (!/\.(?:[cm]?[jt]s|wgsl|rs)$/.test(file)) continue;
    if (file === 'tools/checks/architecture/light-laws.mjs') continue;
    if (file.endsWith('.gen.ts') || file.startsWith('src/generated/')) continue;
    const clean = stripComments(source);
    const lines = clean.split('\n');
    const isSrgbHome = file === 'src/engine/render/shaders/srgb.wgsl' || file === 'src/core/physics/light/srgb.twin.ts';
    const isPhaseHome = file === 'src/engine/render/shaders/phase.wgsl' || file === 'src/core/physics/light/phase.twin.ts';
    const isTsOrWgsl = /\.(?:[cm]?[jt]s|wgsl)$/.test(file);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (isTsOrWgsl && !isSrgbHome && SRGB_TRANSFER.test(line)) {
        const what = 'inline sRGB transfer';
        faults.push({ rule: 'srgb', file, line: i + 1, what, key: `${file}: ${what}` });
      }
      if (isTsOrWgsl && !isSrgbHome && REC709_TRIPLE.test(line)) {
        const what = 'inline Rec.709 luma';
        faults.push({ rule: 'srgb', file, line: i + 1, what, key: `${file}: ${what}` });
      }
      if (isTsOrWgsl && !isPhaseHome && PHASE_HG_DENOM.test(line)) {
        const what = 'inline Henyey-Greenstein phase function';
        faults.push({ rule: 'phase', file, line: i + 1, what, key: `${file}: ${what}` });
      }
      if (file.endsWith('.rs') && PHASE_APPROX.test(line) && (PHASE_HG_DENOM.test(line) || /powf\s*\(\s*1\.5/.test(line))) {
        const what = 'rounded phase normalisation constant';
        faults.push({ rule: 'phase', file, line: i + 1, what, key: `${file}: ${what}` });
      }
    }
  }
  return faults;
}
