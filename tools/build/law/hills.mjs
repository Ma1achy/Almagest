import ts from 'typescript';
import { rustStream } from './rust.mjs';

const terrain = 'src/makers/land/terrain/';
const surfaces = 'src/makers/land/surfaces/';
const crate = terrain + 'hills/rust/';
const gradient = ['fade', 'projection', 'gradientNoise3D'];
const waves = [...gradient, 'coordinate', 'fbm'];
const math = ['two', 'expTail', 'scaleExp', 'exp', 'pow2', 'logMantissa', 'logarithm', 'log', 'log2', 'pow', 'hypot', 'whole',
  'atanTail', 'atan', 'atan2', 'radians', 'quadrant', 'smoothstep01', 'mix', 'sat', 'shown'];
const stamps = ['bearing', 'blocksRemain', 'bowlWeight', 'bite', 'spotReach', 'impactReachM', 'brighten', 'patch', 'footMean', 'bentBy', 'winding', 'lay', 'stampDetailed', 'outsideAge'];
const context = ['fbm', 'brighten', 'patch', 'bentBy', 'winding', 'stampDetailed', 'moonFields', 'warpV'];
const common = [terrain + 'gradient.ts', terrain + 'noise.ts'];
export const hillsTwins = {
  [crate + 'laws.twin.rs']: {
    from: terrain + 'craters-stamp.ts', common: ['src/core/math/vec.ts', ...common, 'src/core/math/det.ts', 'src/core/math/smooth.ts',
      terrain + 'craters-law.ts', terrain + 'hills/layout.ts', surfaces + 'worlds.ts'],
    functions: [...math, ...waves, 'dot', 'scale', 'magnitude', 'scaledUnit', 'exposure', 'warpV', 'moonFields', ...stamps], emit: land,
  },
  [crate + 'rows.twin.rs']: { from: common[1], common: common[0], functions: waves, emit: (source, names) => land(source, names, true) },
};

function records(source) {
  const fields = (name, type = 'f64') => {
    const list = source.match(new RegExp('const ' + name + ' = \\[([^\\]]+)\\] as const'));
    if (!list) throw Error('Declare the fields of ' + name + ' in the hills layout');
    return [...list[1].matchAll(/'(\w+)'/g)].map(m => 'pub ' + m[1] + ': ' + type + ',').join('\n');
  };
  return `
#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct Sample {
${fields('sampleFields')}
}
#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct Crater {
${fields('craterFields')}
${fields('craterVectors', '[f64;3]')}
}
`;
}

function land(source, names, lanes = false) {
  const wide = lanes === true, number = wide ? 'Wide' : 'f64';
  const types = {
    World: '&World', Crater: '&Crater', CraterGround: '&mut Ground', Sampling: 'bool', BroadSum: '&mut Sum<' + number + '>',
    Vector3: '[' + number + ';3]', 'Readonly<Vector3>': '[f64;3]', Float64Array: '&mut [f64]',
  };
  const values = {
    "'divide'": 'false', "'reciprocal'": 'true', 'lost.v': 'broad.slope', 'hidden.varianceM2': 'broad.varianceM2', 'broad.heightM': 'broad.heightM',
    'broad.shortestM': 'broad.shortestM', 'g.cover.length': '(g.cover.len() as f64)',
    'g.bared !== undefined': 'g.airless', 'g.rubble !== undefined': 'g.airless',
    'g.blocks.lastN1': 'g.lastN1', 'g.blocks.soilM': 'g.soilM', 'edge !== undefined': '!edge.is_nan()',
    'k.streaks': '(k.streaks != 0.0)', 'k.id | 0': '(k.id as i64 as i32 as f64)',
  };
  function expression(n, expr, name, laws) {
    if (name === 'scaledUnit' && ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.BarBarToken) {
      return '(if ' + expr(n.left) + ' == 0.0 { ' + expr(n.right) + ' } else { ' + expr(n.left) + ' })';
    }
    if (name === 'fbm' && n.getText() === 'broad') return 'true';
    if (wide && name === 'fbm' && n.getText() === '0' && ['s', 'broad.heightM'].includes(n.parent.getText().split(' =')[0])) return 'Wide::zero()';
    if (wide && name === 'projection' && ts.isElementAccessExpression(n)) {
      const axis = ['GX', 'GY', 'GZ'].indexOf(n.expression.getText());
      if (axis >= 0) return 'Wide::pick(table, h, ' + axis + ' * 256)';
    }
    if (ts.isPropertyAccessExpression(n) && ['k', 'g', 'world'].includes(n.expression.getText())) return n.getText();
    if (ts.isArrayLiteralExpression(n)) return '[' + n.elements.map(expr).join(', ') + ']';
    if (ts.isElementAccessExpression(n) && n.expression.getText() !== 'keptCorners' && ['p','d','q','dir','a','b','out','g.cover'].includes(n.expression.getText())) {
      return n.expression.getText() + '[(' + expr(n.argumentExpression) + ') as usize]';
    }
    if (!ts.isCallExpression(n)) return;
    const call = n.expression.getText();
    if (call === 'noise') {
      const [x,y,z,seed] = n.arguments.map(expr);
      return 'gradientNoise3D(' + [x,y,z,'(' + seed + ' as i64 as u32)','table'].join(', ') + ')';
    }
    if (call === 'fbm') {
      const args = n.arguments.map(expr);
      if (args.length === 6) args.push(expr(laws.get('fbm').parameters[6].initializer));
      if (args.length !== 7) throw Error('Pass the wavelength and amplitude to the surface octave sum');
      return 'fbm(table, ' + args.join(', ') + ', true, &mut Sum::default())';
    }
    if (call === 'unit') return 'scaledUnit(' + n.arguments.map(expr).join(', ') + ')';
    if (call === 'hypot' && n.arguments.length === 2) return 'hypot(' + n.arguments.map(expr).join(', ') + ', 0.0)';
    if (call === 'hash4') return '(super::rain::hash(' + n.arguments.map(a => '(' + expr(a) + ' as i64 as u32)').join(', ') + ') as f64)';
    if (call === 'g.cover.push') return 'g.cover.extend_from_slice(&[' + n.arguments.map(expr).join(', ') + '])';
    if (call === 'craterAngle') return 'bearing(along, k.north, k.east)';
    if (wide && call === 'Math.floor' && name === 'gradientNoise3D') return expr(n.arguments[0]) + '.floor()';
  }
  return rustStream(source, names, {
    context, expression, types, values, lanes: wide, constants: ['REACH_INV3'],
    calls: ['smooth', 'cos', 'sin', ...wide ? ['log2', 'whole', 'pow2', 'shown'] : []],
    prelude: wide ? 'use super::{lanes::Wide, laws::{log2, whole, pow2, shown}, Sum};\n' :
      'use super::{Ground, Sum, World};\nuse self::smoothstep01 as smooth;\n' + records(source),
    returns: { blocksRemain: 'bool', fade: number, projection: number, gradientNoise3D: number, coordinate: number, fbm: number, warpV: '[f64;3]', scaledUnit: '[f64;3]', scale: '[f64;3]' },
    signature(name, params, setup) {
      if (name === 'stampDetailed') params.pop();
      if (name === 'scaledUnit') {
        params.pop();
        return 'let length = magnitude(a);';
      }
      if (!wide) return setup;
      if (name === 'projection') params[1] = 'h: [usize; Wide::COUNT]';
      if (['projection','gradientNoise3D','fade','coordinate'].includes(name)) {
        for (const [i, p] of params.entries()) params[i] = p.replace(/^(x|y|z|value): f64$/, '$1: Wide');
      }
      return setup;
    },
  });
}
