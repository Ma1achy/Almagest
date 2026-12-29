/** Pictures as sharp as the screen, under the dots: what one judges a film by is lost in dots two points wide. */
import type { Inset } from './screen';

export class Fine {
  private readonly made: HTMLCanvasElement[] = []; private keys: string[] = []; private images: CanvasImageSource[] = [];
  /** `under`: the canvas of the dots; `each`: points to a dot. */
  constructor(private readonly under: HTMLCanvasElement) {}
  show(insets: readonly Inset[], each: number) {
    const l = insets.filter(i => i.fine), k = Math.min(2, globalThis.devicePixelRatio || 1);
    while (this.made.length > l.length) { this.made.pop()!.remove(); this.keys.pop(); this.images.pop(); }
    l.forEach((i, n) => {
      const a = i.from ?? 0, b = i.to ?? 1, x = i.x + i.w * a, w = i.w * (b - a), key = [x, i.y, w, i.h, each, k, a, b].join(); if (this.keys[n] === key && this.images[n] === i.image) return;
      let c = this.made[n]; if (!c) { c = this.made[n] = document.createElement('canvas'); c.className = 'fine'; c.style.cssText = 'position:absolute;pointer-events:none'; this.under.before(c); }
      const W = Math.max(1, Math.round(w * each * k)), H = Math.max(1, Math.round(i.h * each * k)); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      c.style.left = x * each + 'px'; c.style.top = i.y * each + 'px'; c.style.width = w * each + 'px'; c.style.height = i.h * each + 'px';
      const s = i.image as HTMLImageElement, sw = s.naturalWidth ?? s.width, sh = s.naturalHeight ?? s.height, g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(s, sw * a, 0, sw * (b - a), sh, 0, 0, W, H); this.keys[n] = key; this.images[n] = i.image;
    });
  }
}
