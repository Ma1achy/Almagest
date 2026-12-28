import { strict as assert } from 'node:assert';
import { WgslParser } from '../../node_modules/wgsl_reflect/wgsl_reflect.module.js';

const types = {
  f32: 'number',
  u32: 'number',
  vec2f: '[number, number]',
  vec3f: 'Vector3',
  vec4f: '[number, number, number, number]',
  vec4u: '[number, number, number, number]',
};

export function matterRecord(source, [name], camel) {
  const nodes = new WgslParser().parse(source);
  const find = id => nodes.find(node => node.name === id);
  const fn = find(name);
  assert.equal(fn.body.length, 1, `Keep ${name} a direct record constructor`);
  const value = fn.body[0].value;
  const record = find(fn.returnType.name);
  assert.equal(value.type.name, record.name, `Return a ${record.name} in ${name}`);
  assert.equal(value.args.length, record.members.length, `Supply every field of ${record.name}`);
  const [row, normal] = fn.args;
  const fields = [], entries = [];
  function initial(node, type) {
    if (node.astNodeType === 'constExpr') return initial(find(node.name).value, type);
    if (node.astNodeType === 'literalExpr') return String(node.value.data[0]);
    if (node.astNodeType === 'varExpr') {
      if (node.name === normal.name && !node.postfix) return 'normal';
      if (node.name === row.name && node.postfix && !node.postfix.postfix) {
        const field = `row.${camel(node.postfix.value)}`;
        return type.startsWith('vec') ? `[...${field}]` : field;
      }
    }
    if (node.astNodeType === 'callExpr' && node.name === 'thin_m') {
      const [code] = node.args;
      assert.deepEqual([code.name, code.postfix?.value, code.postfix?.postfix?.value], [row.name, 'ages', 'w'],
        'Map thin_m to the thickness already decoded by readMaterial');
      return 'row.thickM';
    }
    if (node.astNodeType === 'createExpr' && type === 'vec2f' && node.type.name === 'vec2') {
      const [a, b = a] = node.args;
      return `[${initial(a, 'f32')}, ${initial(b, 'f32')}]`;
    }
    assert.fail(`Teach tools/build/twin-matter.mjs to read ${node.astNodeType} at line ${node.line}`);
  }
  record.members.forEach((member, i) => {
    const key = camel(member.name), type = member.type.name;
    assert.ok(types[type], `Give ${type} a processor type in tools/build/twin-matter.mjs`);
    fields.push(`  ${key}: ${types[type]};`);
    entries.push(`    ${key}: ${initial(value.args[i], type)},`);
  });
  return `import type { ${row.type.name}, Vector3 } from './types';

export interface ${record.name} {
${fields.join('\n')}
}

export function ${camel(name)}(row: ${row.type.name}, normal: Vector3): ${record.name} {
  return {
${entries.join('\n')}
  };
}`;
}
