export type Size = 'small' | 'large';
export const nameOf = (id: string) => id.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export class Samples {
  private readonly held = new Map<string, HTMLImageElement | null>();
  constructor(private readonly came: () => void, private readonly root = './samples') {}
  get(id: string, size: Size): CanvasImageSource | undefined {
    const key = size + '/' + nameOf(id), has = this.held.get(key); if (has !== undefined) return has && has.complete && has.naturalWidth ? has : undefined; if (typeof Image === 'undefined') return undefined;
    if (size === 'large') { const l = [...this.held.keys()].filter(k => k.startsWith('large/')); if (l.length > 24) this.held.delete(l[0]!); }
    const i = new Image(); i.decoding = 'async'; this.held.set(key, i); i.onload = () => this.came(); i.onerror = () => { this.held.set(key, null); this.came(); }; i.src = `${this.root}/${key}.webp`; return undefined;
  }
}
