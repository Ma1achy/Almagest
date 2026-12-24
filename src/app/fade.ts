/**
 * One picture fading into another. A graphics canvas can only be copied in the turn that drew it, so the copy is made with the next
 * frame, and what changes the scene is done after that.
 */
export class Fade {
  private then: (() => void) | null = null;
  private still: HTMLCanvasElement | null = null;
  private late = 0;
  /** `flies`: the change became a flight, which needs no fade. */
  constructor(private scene: HTMLCanvasElement, private ask: () => void, private flies: () => boolean) {}
  hold(then: () => void) {
    this.clear(); this.then = then; this.ask();
    // No frame may come: another scene is still on its way.
    this.late = window.setTimeout(() => this.go(), 300);
  }
  /** Called with every new picture, in the turn that drew it. */
  drawn() {
    if (this.then) {
      const c = document.createElement('canvas'); c.width = this.scene.width; c.height = this.scene.height; c.className = 'still';
      c.getContext('2d')!.drawImage(this.scene, 0, 0); this.scene.after(c); this.still = c; this.go();
      if (this.flies()) this.clear();
    } else if (this.still) {
      const c = this.still; this.still = null; c.style.opacity = '0'; setTimeout(() => c.remove(), 700);
    }
  }
  private go() { clearTimeout(this.late); const then = this.then; this.then = null; then?.(); }
  private clear() { clearTimeout(this.late); this.still?.remove(); this.still = null; }
}
