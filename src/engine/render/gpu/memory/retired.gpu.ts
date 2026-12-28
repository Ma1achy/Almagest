type Owned = { destroy(): void };
const waiting = new WeakMap<GPUDevice, Owned[]>();

export function retire(device: GPUDevice, ...old: (Owned | null | undefined)[]): void {
  const list = waiting.get(device) ?? [];
  waiting.set(device, list);
  for (const o of old) if (o && !list.includes(o)) list.push(o);
}
export function freeRetired(device: GPUDevice): void {
  for (const o of waiting.get(device)?.splice(0) ?? []) o.destroy();
}
