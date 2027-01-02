export class ScratchBuffers {
  private readonly slots: { buffer: GPUBuffer; usage: number }[] = [];
  private next = 0;

  constructor(private readonly device: GPUDevice) {}

  get mark() { return this.next; }

  take(label: string, size: number, usage: number) {
    const at = this.next++, slot = this.slots[at];
    if (slot && slot.usage === usage && slot.buffer.size >= size) return slot.buffer;
    slot?.buffer.destroy();
    const buffer = this.device.createBuffer({ label, size, usage });
    this.slots[at] = { buffer, usage };
    return buffer;
  }

  rewind(mark: number) { this.next = mark; }

  clear() {
    for (const { buffer } of this.slots) buffer.destroy();
    this.slots.length = this.next = 0;
  }
}
