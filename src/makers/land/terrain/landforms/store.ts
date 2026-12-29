import { BoundedMap } from '../../../../core/memory/cache';
const kept = new BoundedMap<string, Float32Array>(16);
export function give(name: string, a: Float32Array): void { kept.set(name, a); }
export function keep(name: string, make: () => Float32Array): Float32Array { let a = kept.get(name); if (!a) kept.set(name, a = make()); return a; }
