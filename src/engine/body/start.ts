import type { BodyPass } from './pass';
import type { BodyScene } from './scene';

export class BodyStart {
  private waiting?: Promise<void>;
  private target: BodyScene | null = null;
  private refused?: string;
  get pending() { return this.waiting; }

  prepare(pass: BodyPass, scene: BodyScene | null, show: (scene: BodyScene | null) => void, again: () => void): void {
    this.target = scene;
    if (scene?.frame.id !== this.refused) this.refused = undefined;
    if (!scene || pass.compiled && !this.waiting) { show(scene); return; }
    if (this.waiting || this.refused) return;
    this.waiting = pass.prepare(scene).then(() => {
      if (this.target) show(this.target);
    }, (error: unknown) => {
      this.refused = scene.frame.id;
      console.error('The star system cannot be drawn.', error);
      if (this.target && this.target.frame.id !== this.refused) {
        this.waiting = undefined;
        this.prepare(pass, this.target, show, again);
      }
    }).finally(() => {
      if (this.waiting === asked) this.waiting = undefined;
      again();
    });
    const asked = this.waiting;
  }

  get holding() { return !!this.target && !!this.waiting; }
}
