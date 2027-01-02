import { SearchHover } from './hover';
import { cameraPlace, cameraRotationMatrix } from '../../engine/render/camera/flight/state';
import { heard } from '../../core/workers/spawn';
import type { FindPage } from '../../search/find/verb';
import type { BareSession } from '../../session';
import type { MarkInquiry, MarkPixel } from '../../session/inquiry/mark-pixels';

export class FindMarks {
  readonly hover: SearchHover;
  private wanted: FindPage['marks'] = [];
  private previous = '';
  private asking = false;
  private readonly overlay = document.createElement('div');

  constructor(private readonly visit: BareSession, private readonly canvas: HTMLCanvasElement) {
    this.hover = new SearchHover(visit);
    canvas.addEventListener('pointermove', event => {
      if (this.overlay.hidden || !this.overlay.childElementCount || event.pointerType === 'touch') return;
      const label = Array.from(this.overlay.children).find(child => {
        const box = child.getBoundingClientRect();
        return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
      });
      this.hover.over(label?.getAttribute('data-address') ?? undefined);
    });
    canvas.addEventListener('pointerleave', () => this.hover.over());
    this.overlay.setAttribute('aria-hidden', 'true');
    this.overlay.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:hidden';
    document.body.append(this.overlay);
  }

  mark(wanted: FindPage['marks']) {
    this.hover.over();
    this.wanted = wanted;
    this.previous = '';
    this.overlay.replaceChildren();
    this.visit.markDirty();
  }

  frame(outside: boolean, nowMs: number) {
    if (outside !== this.overlay.hidden) this.hover.over();
    this.hover.frame(nowMs);
    this.overlay.hidden = outside;
    const { flat, clock, camera, held } = this.visit, wanted = this.wanted, reading = flat?.answer?.reading;
    if (outside || held || this.asking || !wanted.length || !flat || !reading) return;
    if (wanted[0]!.moment !== clock.now) { this.mark([]); return; }
    const eye = cameraPlace(camera, this.visit.flightFrames());
    const view = JSON.stringify([eye.frame.id, eye.cell, eye.offset, Array.from(cameraRotationMatrix(camera)),
      camera.width, camera.height, camera.fovYDeg, camera.zoom, reading.chosen, String(clock.now)]);
    if (view === this.previous) return;
    this.previous = view;
    this.asking = true;
    const asked: MarkInquiry = { of: 'what', marks: wanted.map(mark => mark.address) };
    const read = flat.inquire(asked);
    this.visit.markDirty();
    heard(read.then(told => {
      if (wanted !== this.wanted) return;
      if (!told.ok) { this.visit.notice(told.error.say); return; }
      if (told.value === null) { this.overlay.replaceChildren(); return; }
      const rect = this.canvas.getBoundingClientRect(), labels = new Map(wanted.map(mark => [mark.address, mark.label]));
      this.overlay.replaceChildren(...(told.value as MarkPixel[]).map(({ pixel: [x, y], address }) => {
        const label = document.createElement('span');
        label.style.cssText = 'position:absolute;padding:2px 4px;border-left:2px solid #7dff6a;background:#000b;color:#fff;font:12px monospace';
        label.style.left = rect.left + x * rect.width / camera.width + 'px';
        label.style.top = rect.top + y * rect.height / camera.height + 'px';
        label.setAttribute('data-address', address);
        label.textContent = labels.get(address) ?? address;
        return label;
      }));
    }).finally(() => { this.asking = false; if (wanted !== this.wanted) this.visit.markDirty(); }), 'Find marks could not be drawn');
  }
}
