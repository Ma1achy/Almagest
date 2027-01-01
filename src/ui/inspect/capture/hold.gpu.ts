import { attemptAsync, succeeded, type Result } from '../../../core/result';
import { downloadBlob } from '../../picture/download';
import { base64Of } from '../../picture/png.dev';
import { zip, type Packed } from '../../picture/zip';
import { unusable, type Answer } from '../../../session/agent-tools/answer';
import { addressOfVisit } from '../../../session/inquiry/visit-address';
import type { BareSession } from '../../../session/index';
import { USUAL_UNIVERSE } from '../../../core/random/universe';
import { resume } from '../../agent/frames/data.gpu';
import { poseOf } from '../../flight/moves.dev';

type Captured = NonNullable<ReturnType<NonNullable<BareSession['flat']>['host']['capturedLight']>>;
interface Copied { readonly buffer: GPUBuffer; bytes: Uint8Array }
type Copies = ReadonlyMap<string, readonly Copied[]>;
interface Held { readonly name: string; readonly captured: Captured; readonly copies: Copies; readonly wasHeld: boolean; readonly manifest: object }
const holds = new WeakMap<BareSession, Held>();

export const PIECE_BYTES = 1 << 22;
// source: MEASURED, 57 stops of the chip on 31 December 2026: 42 fell on copies and empty passes that a crowded machine held up, so what counts is how many are sent; 32 MB take the memory of an M3 (100 GB/s) a third of a millisecond
export const COPY_BYTES = 1 << 25;
type ReadFault = { readonly kind: 'read'; readonly why: string };
const drop = (copies: Copies) => { for (const parts of copies.values()) for (const { buffer } of parts) buffer.destroy(); };

export async function copied(device: GPUDevice, buffers: Captured['buffers'], turn: () => Promise<void>): Promise<Result<Copies, ReadFault>> {
  const copies = new Map<string, Copied[]>();
  const read = await attemptAsync(async () => {
    for (const [name, buffer] of buffers) {
      const parts: Copied[] = [];
      copies.set(name, parts);
      for (let at = 0; at < buffer.size; at += COPY_BYTES) {
        const size = Math.min(COPY_BYTES, buffer.size - at), back = device.createBuffer({ label: 'Capture', size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), encoder = device.createCommandEncoder({ label: 'Capture' }), part: Copied = { buffer: back, bytes: new Uint8Array(0) };
        encoder.copyBufferToBuffer(buffer, at, back, 0, size);
        device.queue.submit([encoder.finish()]);
        parts.push(part);
        await back.mapAsync(GPUMapMode.READ);
        // source: WebGPU 5.1, a mapped range is given out once, and a second one over the same bytes is refused
        part.bytes = new Uint8Array(back.getMappedRange());
        await turn();
      }
    }
    return copies;
  }, cause => ({ kind: 'read', why: String(cause) } as const));
  if (!read.ok) drop(copies);
  return read;
}

export function bytesOf(parts: readonly Copied[], offset: number, size: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size);
  for (let done = 0; done < size;) {
    const at = offset + done, from = at % COPY_BYTES, count = Math.min(size - done, COPY_BYTES - from);
    out.set(parts[Math.floor(at / COPY_BYTES)]!.bytes.subarray(from, from + count), done);
    done += count;
  }
  return out;
}

export async function captureHeld(session: BareSession, name: string, turn: () => Promise<void>): Answer {
  const { flat, gpu, camera } = session;
  if (!flat?.answer || !gpu.lease) return unusable('Wait for the first picture');
  const had = holds.get(session);
  if (had) return unusable(`The capture ${had.name} is still held. End it with capture --end`);
  const wasHeld = session.held;
  session.held = true;
  await gpu.lease.device.queue.onSubmittedWorkDone();
  const captured = flat.host.capturedLight();
  if (!captured) {
    if (!wasHeld) resume(session);
    return unusable('Only the light picture can be captured, and it is not up yet. Try view light, then until late=0');
  }
  const copies = await copied(gpu.lease.device, captured.buffers, turn);
  if (!copies.ok) {
    if (!wasHeld) resume(session);
    return unusable('The buffers could not be copied. ' + copies.error.why);
  }
  const { reading } = flat.answer, obs = session.travel?.obs ?? session.obs;
  const manifest = { name, widthPx: camera.width, heightPx: camera.height, pose: poseOf(session), address: addressOfVisit(session), seed: obs?.universeSeed ?? USUAL_UNIVERSE, moment: String(session.clock.now),
    version: __ALMAGEST_VERSION__, frame: flat.host.stats.frame, numbers: { ...flat.numbers }, chosen: reading.chosen, late: reading.late, faults: reading.faults, without: session.debug.without ?? [], hosts: flat.host.picture.states(),
    passes: captured.passes.map(({ name, entry, bindings }) => ({ name, entry, bindings, code: name + '.wgsl' })), buffers: Object.fromEntries(Array.from(captured.buffers, ([key, { size }]) => [key, size])),
    notIn: 'The passes that lay solids, ground and water before the light are kept by their result, the hits. The camera instrument is not in the replay.' };
  holds.set(session, { name, captured, copies: copies.value, wasHeld, manifest });
  return succeeded({ ...manifest, code: Object.fromEntries(captured.passes.map(pass => [pass.name, pass.code])), pieceBytes: PIECE_BYTES });
}

export async function capturePiece(session: BareSession, part: string): Answer {
  const held = holds.get(session), [key = '', from, count] = part.split(':'), buffer = held?.captured.buffers.get(key), offset = Number(from), size = Number(count);
  if (!held) return unusable('Begin with capture NAME');
  if (!buffer) return unusable(`Choose a buffer of ${[...held.captured.buffers.keys()].join(', ')}`);
  if (!(offset >= 0 && offset % 4 === 0 && size > 0 && size % 4 === 0 && size <= PIECE_BYTES && offset + size <= buffer.size)) return unusable(`Give ${key}:OFFSET:COUNT in whole words within ${buffer.size} bytes, at most ${PIECE_BYTES} at once`);
  const bytes = bytesOf(held.copies.get(key)!, offset, size);
  return succeeded({ part, base64: bytes.some(byte => byte !== 0) ? base64Of(bytes) : '' });
}

export function captureEnd(session: BareSession): Answer {
  const held = holds.get(session);
  holds.delete(session);
  if (held) drop(held.copies);
  if (held && !held.wasHeld) resume(session);
  return Promise.resolve(succeeded({ ended: held?.name ?? null }));
}

export async function captureSaved(session: BareSession, name: string, turn: () => Promise<void>): Answer {
  const taken = await captureHeld(session, name, turn);
  if (!taken.ok) return taken;
  const { captured, manifest, copies } = holds.get(session)!, files: Packed[] = [{ name: 'capture.json', file: new Blob([JSON.stringify(manifest)]) }, ...captured.passes.map(({ name: pass, code }) => ({ name: pass + '.wgsl', file: new Blob([code]) }))];
  for (const [key, { size }] of captured.buffers) {
    const parts: BlobPart[] = [];
    for (let at = 0; at < size; at += PIECE_BYTES) parts.push(bytesOf(copies.get(key)!, at, Math.min(PIECE_BYTES, size - at)));
    files.push({ name: key + '.bin', file: new Blob(parts) });
  }
  await captureEnd(session);
  const packed = await zip(files);
  if (!packed.ok) return unusable('The capture could not be packed: ' + packed.error.kind);
  downloadBlob(packed.value, `almagest-capture-${name}.zip`, 'application/zip');
  return succeeded({ saved: `almagest-capture-${name}.zip`, bytes: packed.value.size });
}
