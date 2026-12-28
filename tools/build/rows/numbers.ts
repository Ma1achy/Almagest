import { broken } from '../../../src/core/result';

type Scalar = 'f32' | 'u32' | 'i32' | 'float' | 'integer';
type Values = Readonly<Record<string, number>>;

function declaration(type: Scalar, name: string, value: number) {
  if (!Number.isFinite(value)) broken(`Give ${name} a finite value`);
  if (type === 'float' || type === 'f32') {
    const literal = /[.e]/.test(String(value)) ? String(value) : `${value}.`;
    return `const ${name}${type === 'f32' ? ': f32' : ''} = ${literal};`;
  }
  if (!Number.isSafeInteger(value) || type === 'u32' && value < 0) broken(`Give ${name} an integer of type ${type}`);
  if (type === 'i32') return `const ${name}: i32 = ${value};`;
  return `const ${name} = ${value}${type === 'u32' ? 'u' : ''};`;
}

export function numbers(prefix: string, groups: Partial<Record<Scalar, Values>>) {
  const wgsl = () => Object.entries(groups).flatMap(([type, values]) =>
    Object.entries(values).map(([name, value]) => declaration(type as Scalar, name, value))).join('\n');
  return { prefix, wgsl };
}
