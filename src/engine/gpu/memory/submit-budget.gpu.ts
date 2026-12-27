import { type CutKind, type BandPart } from './march';

export type SubmitCut = (kind: CutKind, estimateMs: number, marchPixels: number, band?: BandPart) => void;

export function splitEncoder(
  device: GPUDevice,
  submit: (commands: GPUCommandBuffer, kind: CutKind, estimateMs: number, marchPixels: number, band?: BandPart) => void,
): {enc: GPUCommandEncoder; cut: SubmitCut; send: () => void} {
  let inner = device.createCommandEncoder();
  const own = new Map<PropertyKey, unknown>();
  const enc = new Proxy({} as GPUCommandEncoder, {
    get: (_, key) => {
      if (own.has(key)) return own.get(key);
      const value: unknown = Reflect.get(inner, key, inner);
      return typeof value === 'function' ? (...args: unknown[]) => (Reflect.get(inner, key, inner) as (...args: unknown[]) => unknown).apply(inner, args) : value;
    },
    set: (_, key, value) => { own.set(key, value); return true; },
  });
  const take = () => {
    const commands = inner.finish();
    inner = device.createCommandEncoder();
    return commands;
  };
  return {enc, cut: (kind, estimateMs, marchPixels, band) => submit(take(), kind, estimateMs, marchPixels, band), send: () => device.queue.submit([take()])};
}
