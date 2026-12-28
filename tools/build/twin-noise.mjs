import { WgslParser } from '../../node_modules/wgsl_reflect/wgsl_reflect.module.js';
import { rustWords } from './twin-words.mjs';

const types = { f32: 'f64', i32: 'i64', u32: 'u32', bool: 'bool' };

function scalar(node, literals) {
  if (node.postfix) throw Error('Use scalar coordinates in a Rust noise twin');
  const value = child => scalar(child, literals);
  switch (node.astNodeType) {
    case 'varExpr': return literals.get(node.name) ?? node.name;
    case 'literalExpr': return node.value.data[0] + (node.type.name === 'u32' ? 'u32' : '');
    case 'unaryOp': return '(' + node.operator + value(node.right) + ')';
    case 'binaryOp': return '(' + value(node.left) + ' ' + node.operator + ' ' + value(node.right) + ')';
    case 'callExpr': case 'createExpr': {
      const fn = node.name ?? node.type.name;
      const args = node.args.map(value);
      const [x, y, z] = args;
      if (types[fn]) return '(' + x + ' as ' + types[fn] + ')';
      if (fn === 'select') return '(if ' + z + ' { ' + y + ' } else { ' + x + ' })';
      if (fn === 'mix') return '((1.0 - ' + z + ') * ' + x + ' + ' + z + ' * ' + y + ')';
      if (['abs', 'sqrt', 'floor', 'ceil', 'min'].includes(fn)) return 'f64::' + fn + '(' + args.join(', ') + ')';
      return fn + '(' + args.join(', ') + ')';
    }
    default: throw Error('Give the Rust noise twin a scalar expression in place of ' + node.astNodeType);
  }
}

function statements(list, literals, indent) {
  const value = child => scalar(child, literals);
  const block = body => '{\n' + statements(body, literals, indent + '    ') + '\n' + indent + '}';
  const line = s => {
    switch (s.astNodeType) {
      case 'let': case 'var': return (s.astNodeType === 'var' ? 'let mut ' : 'let ') + s.name + ' = ' + value(s.value) + ';';
      case 'assign': return value(s.variable) + ' ' + s.operator + ' ' + value(s.value) + ';';
      case 'return': return value(s.value);
      case 'if': {
        if (s.elseif?.length) throw Error('Use two branches in a Rust noise twin');
        return 'if ' + value(s.condition) + ' ' + block(s.body) + (s.else ? ' else ' + block(s.else) : '');
      }
      case 'for': {
        const i = s.init.name;
        if (s.condition.left.name !== i || s.condition.operator !== '<' || s.increment.variable.name !== i || s.increment.operator !== '++') throw Error('Count up by one to an exclusive limit');
        return 'for ' + i + ' in ' + value(s.init.value) + 'i64..' + value(s.condition.right) + ' ' + block(s.body);
      }
      default: throw Error('Use a scalar loop or expression in place of ' + s.astNodeType);
    }
  };
  return list.map(s => indent + line(s)).join('\n');
}

export function rustNoise(source, functions, camel, declaration) {
  return functions.map(name => {
    const text = declaration(source, name);
    if (!text) throw Error('Define ' + name + ' in the shader');
    if (/-> u32/.test(text)) return rustWords(text);
    const literals = new Map();
    const code = text.replace(/\b\d+\.\d+\b/g, literal => {
      const key = 'decimal_' + literals.size;
      literals.set(key, literal + 'f64');
      return key;
    });
    const fn = new WgslParser().parse(code)[0];
    const args = fn.args.map(a => a.name + ': ' + types[a.type.name]).join(', ');
    const signature = 'pub fn ' + fn.name + '(' + args + ') -> ' + types[fn.returnType.name];
    if (signature.includes('undefined')) throw Error('Use scalar types in ' + name);
    return '#[inline]\n' + signature + ' {\n' + statements(fn.body, literals, '    ') + '\n}';
  }).join('\n\n');
}
