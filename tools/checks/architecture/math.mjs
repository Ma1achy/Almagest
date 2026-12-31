const laws = [
  ['core/random/mulberry.ts', /0x6d2b79f5|1831565813/i],
  ['core/random/dice.ts', /0x43b0d7e5|0x2360ed05|3\.654152885|\.00492867323|\.9277\s*-\s*3\.6224/i],
  ['core/math/smooth.ts', /\b(?:function\s+|const\s+)(?:smooth(?:step(?:01)?|range|01)?|sstep)\s*(?:=\s*)?\([^()\n]*,[^()\n]*,[^()\n]*\)[^{};]*\{[^{}]{0,250}\b(\w+)\s*\*\s*\1\s*\*\s*\(3(?:\.0)?\s*-\s*2(?:\.0)?\s*\*\s*\1\s*\)/i],
  ['makers/land/terrain/rand.ts', /0x4cf5ad43/i],
  ['makers/land/terrain/noise.ts', /0\.37\s*\*\s*\w+[^;\n]+0\.71\s*\*\s*\w+[^;\n]+0\.13\s*\*\s*\w+[^;\n]+\*\s*131/],
  ['core/math/det.ts', /\bfunction\s+(?:d?(?:atan2?|a?sin|a?cos|tan[h]?|exp2?|log2?|pow)|expExact|lnExact|naturalLog)\s*\(\s*\w+\s*:\s*number\b|\b(?:1\.90821492927|2\.88539008177)\d*/],
  ['core/math/vec.ts', /\b(?:function|const)\s+(?:q(?:uat)?)?slerp\b|\b(?:dot|cosTheta)\s*>\s*0?\.999(?:999)?5\b/i],
  ['core/math/vec.ts', /\bfunction\s+(?:cross|dot|sub|scale|add)3\s*\(\w+:\s*(?:Vec3|Vector3)\b|\bconst\s+v(?:Add|Sub|Scale|Dot|Cross)\s*=\s*\(\w+:\s*Vec3\b/],
  ['core/math/vec.ts', /\bexport\s+const\s+(?:cross|dot|add|scale|sub)\s*=\s*\(\w+:\s*(?:Vec3|Vector3)\b/],
  ['core/math/fourier/fft.ts', /while\s*\(\s*(\w+)\s*&\s*(\w+)\s*\)\s*\{\s*\1\s*\^=\s*\2|\b(?:twiddleTable|bitReversal)\s*\(|\b(?:bits|b)\s*=\s*Math\.log2\(n\)[^{}]{0,160}(?:flip|turn|rev)\b/],
  ['core/math/fourier/mixed-radix.ts', /class\s+Fft\s*\{|\bwhile\s*\(m\s*<\s*2\s*\*\s*n\s*-\s*1\)\s*m\s*\*=\s*2/],
  ['core/math/fourier/fft.rs', /\.reverse_bits\(\)\s*>>|while\s+\w+\s*&\s*\w+\s*>\s*0\s*\{\s*\w+\s*\^=/],
  ['core/random/lattice.twin.ts', /0x8da6b343[^;{}]{0,50}[+^][^;{}]{1,70}0xd8163841|0x2c1b3c6du?\)?;[^{}]{1,75}>>[> ]*\s*12u?[^{}]{1,60}0x297a2d39/i],
  ['core/random/lattice.wgsl', /0x8da6b343[^;{}]{0,50}[+^][^;{}]{1,70}0xd8163841|0x2c1b3c6du?\)?;[^{}]{1,75}>>[> ]*\s*12u?[^{}]{1,60}0x297a2d39/i],
  ['core/random/lattice.twin.rs', /0x8da6b343[^;{}]{0,50}[+^][^;{}]{1,70}0xd8163841|0x2c1b3c6du?\)?;[^{}]{1,75}>>[> ]*\s*12u?[^{}]{1,60}0x297a2d39/i],
  ['makers/cosmos/magnetism/star/noise.twin.ts', /\b(?:0x8da6b343|0x2c1b3c6d|739982445)\b[^{}]{0,125}\b(?:0x297a2d39|695872825)\b[^{}]{0,230}(?:0\.42|\.42)\s*\*|31\.7\s*,\s*5\.1[^;]{1,115}47\.3\s*,\s*11\.9/i],
  ['kinds/cosmos/primordial/shaders/early-noise.wgsl', /2147483647u?[^;{}]{1,62}1274126177u?[^{}]{1,140}>>[> ]*\s*16u?[^;{}]{1,55}2246822519/],
  ['kinds/cosmos/primordial/gas/young/noise.twin.ts', /2147483647u?[^;{}]{1,62}1274126177u?[^{}]{1,140}>>[> ]*\s*16u?[^;{}]{1,55}2246822519/],
  ['kinds/cosmos/primordial/rust/src/noise.twin.rs', /2147483647u?[^;{}]{1,62}1274126177u?[^{}]{1,140}>>[> ]*\s*16u?[^;{}]{1,55}2246822519/],
  ['kinds/cosmos/birth-disc/noise.wgsl', /fn\s+\w+\b[^{}]*\{[^{}]{1,340}1664525[^{}]{1,320}7919/],
  ['kinds/cosmos/birth-disc/rust/src/noise.twin.rs', /fn\s+\w+\b[^{}]*\{[^{}]{1,340}1664525[^{}]{1,320}7919/],
];

export const MATH_SAYS = { repeatedMath: 'Import the calculation from its shared home. Keep differences in its arguments.' };

export function mathPlaces(files) {
  const faults = [];
  for (const [file, source] of files) {
    if (!file.startsWith('src/') || !/\.(ts|rs|wgsl)$/.test(file) || /\.(gen|twin)\.ts$/.test(file)) continue;
    const code = source.replace(/\/\*[^]*?\*\/|\/\/[^\n]*/g, match => match.replace(/[^\n]/g, ' ')).replace(/0x[\da-f_]+/gi, number => number.replaceAll('_', ''));
    for (const [path, pattern] of laws) {
      const home = 'src/' + path;
      if (file === home || !file.endsWith('.' + path.split('.').at(-1))) continue;
      const at = code.search(pattern);
      if (at < 0) continue;
      const what = 'Use ' + home;
      faults.push({ file, line: code.slice(0, at).split('\n').length, rule: 'repeatedMath', key: file + ': ' + what, what });
    }
  }
  return faults;
}
