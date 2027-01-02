import { retire } from '../gpu/memory/retired.gpu';
import { wholeBytes } from './grown.gpu';
import { COPY_BYTES, DEFAULT_PAGE_SLOT_BYTES, StoreRoom, type CopyBudget } from './room';
import { bufferTransfer, Transfer } from './transfer.gpu';

interface Holding<T> { readonly resource: T; readonly bytes: number }
interface Change<T> extends Holding<T> { readonly transfer: Transfer }

export class Backing<T extends GPUBuffer | GPUTexture> {
  private current: Holding<T>;
  private next?: Change<T>;
  private readonly room: StoreRoom;

  constructor(
    private readonly device: GPUDevice,
    private readonly limitBytes: number,
    private readonly make: (bytes: number) => Holding<T>,
    private readonly copy: (from: T, to: T, bytes: number) => Transfer,
    minimumBytes = wholeBytes(0),
    stepBytes = COPY_BYTES,
    initialBytes = 0,
  ) {
    this.room = new StoreRoom(limitBytes <= DEFAULT_PAGE_SLOT_BYTES ? limitBytes : minimumBytes, stepBytes);
    this.current = make(this.room.target(0, Math.max(initialBytes, this.room.minimumBytes), limitBytes));
  }

  get resource(): T { return this.current.resource; }
  get bytes(): number { return this.current.bytes + (this.next?.bytes ?? 0); }
  due(nowS: number): boolean { return this.room.due(nowS); }
  get changing(): boolean { return !!this.next; }

  advance(needBytes: number, writtenBytes: () => number, budget: CopyBudget, nowS?: number, stepBytes?: number): void {
    const { current } = this;
    if (this.next && (this.next.bytes < current.bytes ? needBytes > this.next.bytes : needBytes <= current.bytes)) {
      retire(this.device, this.next.resource);
      this.next = undefined;
    }
    if (!this.next) {
      const target = this.room.target(current.bytes, needBytes, this.limitBytes, nowS, stepBytes);
      if (target === current.bytes) return;
      const bytes = writtenBytes();
      const made = this.make(target);
      this.next = { ...made, transfer: this.copy(current.resource, made.resource, Math.min(bytes, made.bytes)) };
    }
    if (this.next.transfer.send(budget)) {
      this.current = { resource: this.next.resource, bytes: this.next.bytes };
      this.next = undefined;
      retire(this.device, current.resource);
    }
  }

  fits(endBytes: number): boolean {
    return endBytes <= this.current.bytes && (!this.next || endBytes <= this.next.bytes);
  }

  write(send: (resource: T) => void): void {
    send(this.current.resource);
    if (this.next) send(this.next.resource);
  }

  destroy(): void {
    this.current.resource.destroy();
    this.next?.resource.destroy();
  }
}

export function bufferBacking(device: GPUDevice, label: string, ceilingBytes: number, usage = 0, initialBytes = 0, stepBytes = COPY_BYTES) {
  const flags = usage | GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
  return new Backing(device, wholeBytes(ceilingBytes),
    bytes => ({ resource: device.createBuffer({ label, size: bytes, usage: flags }), bytes }),
    (from, to, bytes) => bufferTransfer(device, label, from, to, [{ from: 0, to: 0, bytes }]), wholeBytes(0), stepBytes, initialBytes);
}

export function atlasBacking(device: GPUDevice, side: number, cols: number, layers: number) {
  const label = 'Chip texture atlas', width = side * cols;
  const rowBytes = width * 4, stripBytes = rowBytes * side, layerBytes = rowBytes * width;
  const step = Math.max(stripBytes, Math.floor(COPY_BYTES / stripBytes) * stripBytes);
  return new Backing(device, layers * layerBytes, bytes => {
    const depth = Math.ceil(bytes / layerBytes), height = Math.min(width, side * Math.ceil(bytes / stripBytes));
    const resource = device.createTexture({ label, size: [width, height, depth], format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST });
    return { resource, bytes: rowBytes * height * depth };
  }, (from, to, bytes) => {
    const strips = Math.ceil(bytes / stripBytes);
    return new Transfer(device, label, [{ from: 0, to: 0, bytes: strips * stripBytes }], (encoder, held) => {
      for (const { from: start, bytes: count } of held) for (let at = start; at < start + count;) {
        const y = (at % layerBytes) / rowBytes, origin = [0, y, Math.floor(at / layerBytes)];
        const rows = Math.min(width - y, (start + count - at) / rowBytes);
        encoder.copyTextureToTexture({ texture: from, origin }, { texture: to, origin }, [width, rows, 1]);
        at += rows * rowBytes;
      }
      return undefined;
    }, rowBytes);
  }, stripBytes, step);
}
