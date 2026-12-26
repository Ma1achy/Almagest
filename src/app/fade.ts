import { cameraViewKey, type CameraState } from '../core/camera';
/**
 * One picture fading into another. A graphics canvas can only be copied in the turn that drew it, so the copy is made with the next
 * frame, and what changes the scene is done after that.
 */
export class Fade {
  private then: (() => unknown) | null = null;
  /** What the kept picture stays for: the scene that is on its way. */ private waits: object | null = null;
  private still: HTMLCanvasElement | null = null;
  private late = 0;
  private asked: ((small: HTMLCanvasElement) => void) | null = null;
  /** The picture that was kept last, small. */ small: HTMLCanvasElement | null = null;
  /** `flies`: the change became a flight, which needs no fade. */
  constructor(private scene: HTMLCanvasElement, private ask: () => void, private flies: () => boolean) {}
  /** `then` may give a promise: the kept picture stays until that is settled. Asked again meanwhile, the same one stays on. */
  hold(then: () => unknown) {
    if (this.still && (this.waits || this.preview)) { this.preview = this.waits = null; this.run(then); return; }
    this.clear(); this.then = then; this.ask();
    // No frame may come: another scene is still on its way.
    this.late = window.setTimeout(() => this.go(), 300);
  }
  /** A small copy of the next picture. */
  peek(then: (small: HTMLCanvasElement) => void) { this.asked = then; this.ask(); }
  /** Called with every new picture, in the turn that drew it. */
  drawn(coarse = false, epoch?: number, camera?: CameraState) {
    if (this.preview && (!camera || this.preview.epoch !== epoch || this.preview.view !== cameraViewKey(camera))) this.clear();
    if (coarse && camera && !this.then && !this.waits && !this.asked) {
      this.clear();
      this.keep();
      this.preview = { epoch, view: cameraViewKey(camera) };
      return;
    }
    this.preview = null;
    if (this.asked || this.then) {
      const { width: w, height: h } = this.scene, s = document.createElement('canvas'), k = Math.max(88 / w, 30 / h); s.width = 88; s.height = 30;
      s.getContext('2d')!.drawImage(this.scene, (88 - w * k) / 2, (30 - h * k) / 2, w * k, h * k); const then = this.asked; this.asked = null; this.small = s; then?.(s);
    }
    if (this.then) {
      this.keep(); this.go();
      if (this.flies()) this.clear();
    } else if (this.still && !this.waits) {
      const c = this.still; this.still = null; c.style.opacity = '0'; setTimeout(() => c.remove(), 700);
    }
  }
  private preview: { epoch?: number; view: string } | null = null;
  private keep() {
    const c = document.createElement('canvas');
    c.width = this.scene.width; c.height = this.scene.height; c.className = 'still';
    c.getContext('2d')!.drawImage(this.scene, 0, 0);
    this.scene.after(c); this.still = c;
  }
  private go() { clearTimeout(this.late); const then = this.then; this.then = null; if (then) this.run(then); }
  private run(then: () => unknown) {
    const r = then(); if (!(r instanceof Promise)) { this.ask(); return; }
    const mine = this.waits = {}, free = () => { if (this.waits === mine) { this.waits = null; this.ask(); } }; r.then(free, free);
  }
  /** A kept picture is on the screen, or about to be. */ get busy() { return !!this.still || !!this.then; }
  /** Away with it at once: the eye moves on. */ drop() { if (!this.then) this.clear(); }
  private clear() { clearTimeout(this.late); this.waits = null; this.preview = null; this.still?.remove(); this.still = null; }
}
