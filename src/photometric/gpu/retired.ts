/** Buffers and textures replaced while a frame is being recorded. Its earlier passes may still read them, and a frame that names a destroyed one is refused whole. */
type Owned = { destroy(): void };
const waiting = new WeakMap<GPUDevice, Owned[]>();

/** Instead of `old.destroy()` wherever something is made anew with a frame open: it lives until that frame has been sent. */
export function retire(device: GPUDevice, ...old: (Owned | null | undefined)[]): void {
  const list = waiting.get(device) ?? [];
  waiting.set(device, list);
  for (const o of old) if (o && !list.includes(o)) list.push(o);
}
/** After a frame's submit, with no other frame being recorded: work already sent keeps what it uses. */
export function freeRetired(device: GPUDevice): void {
  for (const o of waiting.get(device)?.splice(0) ?? []) o.destroy();
}
