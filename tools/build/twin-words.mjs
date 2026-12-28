import { WgslParser } from '../../node_modules/wgsl_reflect/wgsl_reflect.module.js';

function word(node) {
  switch (node.astNodeType) {
    case 'literalExpr': return node.value.data[0] + 'u32';
    case 'createExpr': {
      if (node.type.name !== 'u32') throw Error('Cast the lattice coordinate to u32');
      return '(' + word(node.args[0]) + ' as u32)';
    }
    case 'varExpr': return node.name;
    case 'callExpr': return node.name + '(' + node.args.map(word).join(', ') + ')';
    case 'binaryOp': {
      const left = word(node.left), right = word(node.right);
      if (node.operator === '*') return left + '.wrapping_mul(' + right + ')';
      if (node.operator === '+') return left + '.wrapping_add(' + right + ')';
      if (['>>', '<<', '&', '|', '^'].includes(node.operator)) return '(' + left + ' ' + node.operator + ' ' + right + ')';
    }
  }
  throw Error('Use unsigned word arithmetic in a Rust lattice twin');
}

export function rustWords(source) {
  return new WgslParser().parse(source).map(fn => {
    if (fn.returnType?.name !== 'u32' || fn.args.some(arg => !['i32', 'u32'].includes(arg.type.name))) throw Error('Give the lattice function integer arguments and a u32 result');
    const args = fn.args.map(a => a.name + (a.type.name === 'u32' ? ': u32' : ': i64')).join(', ');
    const lines = fn.body.map(s => {
      if (s.astNodeType === 'let') return '    let ' + s.name + ' = ' + word(s.value) + ';';
      if (s.astNodeType === 'return') return '    ' + word(s.value);
      throw Error('Use let and return in a Rust lattice twin');
    });
    return ['#[inline]', 'pub fn ' + fn.name + '(' + args + ') -> u32 {', ...lines, '}'].join('\n');
  }).join('\n\n');
}
