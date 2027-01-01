import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';

const run = WgslExec.prototype, evaluate = run.evalExpression, binary = run._evalBinaryOpValue, assign = run._assign, rowOf = run._callConstructorVec;
const BINARY = Object.getPrototypeOf(new WgslParser().parse('fn half(x: u32) -> u32 { return x >> 1u; }')[0].body[0].value);

// source: WGSL, arithmetic and bit expressions: whole numbers wrap at 32 bits, a division by nought gives the left side and a remainder nought, and a right shift of a u32 fills with zeros. wgsl_reflect 1.6.0 works in doubles and signed bits
const WHOLE = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': Math.imul,
  '/': (a, b) => b ? Math.trunc(a / b) : a, '%': (a, b) => b ? a % b : 0,
  '&': (a, b) => a & b, '|': (a, b) => a | b, '^': (a, b) => a ^ b, '<<': (a, b) => a << b, '>>': (a, b, unsigned) => unsigned ? a >>> b : a >> b,
};
const kinds = new Map();
function kindOf(value) {
  const name = value?.data && value.typeInfo?.getTypeName();
  if (!name) return undefined;
  if (!kinds.has(name)) kinds.set(name, /^(?:u32|vec[234](?:u|<u32>))$/.test(name) ? 'u32' : /^(?:i32|vec[234](?:i|<i32>))$/.test(name) ? 'i32' : name);
  return kinds.get(name);
}
const isWhole = kind => kind === 'u32' || kind === 'i32';

function whole(exec, operator, left, right) {
  const shifts = operator === '<<' || operator === '>>', a = kindOf(left), b = kindOf(right);
  if (!WHOLE[operator] || !(isWhole(a) || !shifts && isWhole(b)) || !(isWhole(a) || a === 'x32') || !(isWhole(b) || b === 'x32')) return undefined;
  const unsigned = a === 'u32' || !shifts && b === 'u32', lanes = Math.max(left.data.length, right.data.length);
  const type = lanes > 1 ? exec.getTypeInfo(`vec${lanes}${unsigned ? 'u' : 'i'}`) : (isWhole(a) ? left : right).typeInfo, at = (value, i) => value.data[value.data.length > 1 ? i : 0];
  const made = Array.from({ length: lanes }, (_, i) => { const x = WHOLE[operator](at(left, i), at(right, i), unsigned); return unsigned ? x >>> 0 : x | 0; });
  return lanes > 1 ? exec._makeCwiseData(new (unsigned ? Uint32Array : Int32Array)(made), type) : new left.constructor(made[0], type);
}

// source: WGSL, value constructors: a float is cut towards nought and held to the range of the type, a whole number keeps its bits
const RANGE = { u: [0, 4294967295], i: [-2147483648, 2147483647] };
run._callConstructorVec = function (node, context) {
  const asked = /^vec([234])(?:<([ui])32>|([ui]))$/.exec(node.type.getTypeName()), of = asked && (asked[2] ?? asked[3]);
  if (!of || !node.args?.length) return rowOf.call(this, node, context);
  const parts = node.args.map(arg => this.evalExpression(arg, context)), lanes = Number(asked[1]);
  if (parts.some(part => !part?.data)) return rowOf.call(this, { ...node, args: parts.map(held => ({ held })) }, context);
  const [least, most] = RANGE[of], given = parts.flatMap(part => Array.from(part.data, x => Number.isInteger(x) && !(part.data instanceof Float32Array) ? of === 'u' ? x >>> 0 : x | 0 : Math.min(Math.max(Math.trunc(x) || 0, least), most)));
  const row = new (of === 'u' ? Uint32Array : Int32Array)(given.length === 1 ? Array(lanes).fill(given[0]) : given);
  return this._makeCwiseData(row, this.getTypeInfo(node.type)).getSubData(this, node.postfix, context);
};
run.evalExpression = function (node, context) { return node.held ?? evaluate.call(this, node, context); };
run._evalBinaryOpValue = function (node, context) {
  const left = this.evalExpression(node.left, context), right = this.evalExpression(node.right, context);
  return whole(this, node.operator, left, right) ?? binary.call(this, { operator: node.operator, line: node.line, left: { held: left }, right: { held: right } }, context);
};
run._assign = function (node, context) {
  const operator = node.operator.slice(0, -1);
  if (!WHOLE[operator]) return assign.call(this, node, context);
  const right = this.evalExpression(node.value, context), set = (changed, value) => Object.assign(Object.create(Object.getPrototypeOf(node)), node, changed, { value });
  if (kindOf(right) !== 'x32' && !isWhole(kindOf(right))) return assign.call(this, set({}, { held: right }), context);
  return assign.call(this, set({ operator: '=' }, Object.assign(Object.create(BINARY), { operator, line: node.line, left: node.variable, right: { held: right } })), context);
};

// source: WGSL, countOneBits; the package shifts with the sign, so a number with its top bit set never ends
const probe = new WgslExec(new WgslParser().parse('@compute @workgroup_size(1) fn main() {}'));
const builtins = Object.getPrototypeOf(probe.builtins), choose = builtins.Select;
builtins._countOneBits = word => { let bits = 0; for (let left = word >>> 0; left; left >>>= 1) bits += left & 1; return bits; };
builtins.Select = function (node, context) {
  const [no, yes, which] = node.args.map(arg => this.exec.evalExpression(arg, context));
  if (!isWhole(kindOf(no)) || !(which?.data?.length > 1)) return choose.call(this, { ...node, args: [no, yes, which].map(held => ({ held })) }, context);
  return this.exec._makeCwiseData(no.data.map((x, i) => which.data[i] ? yes.data[i] : x), no.typeInfo);
};
