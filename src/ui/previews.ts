/**
 * Small pictures of what a choice would give, made while nothing else is asked of the graphics card: the scene on each film, and the light
 * after each stage of the camera. Only what the list shows is made, one at a time, and it is thrown away when the view changes.
 */
import { heard } from '../core/spawn';
import { filmCamera } from '../engine/film/camera';
import { automaticSeconds, filmDevice, type FilmId } from '../engine/film/device';
import { loadTableQuietly } from '../engine/film/halation';
import type { Tap } from '../engine/camera/graph/observe';
import type { PageSession as RendererSession } from '../session/page-session';

/** A frame may take many seconds on a slow chip. */
const SHOWN = 'tap display', SHOWN_MS = 30_000;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Everything a picture depends on. */
const view = (s: RendererSession) => JSON.stringify([s.camera, s.obs, s.params.seed, s.paramsEpoch, String(s.clock.now)]);
/** The film in use, and how it is exposed, do not change what the others would show. */
const filmView = (s: RendererSession) => JSON.stringify([{ ...s.camera, filmFocalMm: undefined }, { ...s.obs, filmDevice: undefined, filmAutomatic: undefined, filmProgram: undefined, filmIndex: undefined, filmAperture: undefined, filmSeconds: undefined, surveyReplay: undefined, filmFrameEdition: undefined },
  s.params.seed, s.paramsEpoch, String(s.clock.now)]);
const keyOf = (s: RendererSession, name: string) => name.startsWith('film ') ? filmView(s) : view(s);
function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

export class Previews {
  /** Is a list open that shows them? */ live: () => boolean = () => false;
  private films = new Map<string, { key: string; image: HTMLCanvasElement }>();
  private taps = new Map<Tap, { key: string; image: HTMLCanvasElement }>();
  /** What the last drawing of the list asked for, and when. */
  private asked = new Map<string, number>();
  /** The finished view is wanted as soon as it is drawn. */ private waits?: (shown: HTMLCanvasElement) => void;
  /** Not tried again for the same view. */ private failed = new Set<string>();
  private running = false;
  /** It makes pictures now: the viewer, at rest, does not refine its own in between. Whatever the visitor does goes first. */ busy = false;
  private quiet = 0;
  constructor(private session: RendererSession, private made: () => void) {}

  /** The viewer has just drawn, in this very frame. */
  drawn(shown: HTMLCanvasElement) { this.waits?.(shown); }
  /** The scene on this film. An older picture stands in until the new one is there. */
  film(id: FilmId) { return this.get('film ' + id, this.films.get(id)); }
  /** The light after a stage. */
  tap(id: Tap) { return this.get('tap ' + id, this.taps.get(id)); }
  private get(name: string, has?: { key: string; image: HTMLCanvasElement }) {
    if (has?.key !== keyOf(this.session, name) && this.session.backend === 'webgpu') { this.asked.set(name, performance.now()); heard(this.pump(), 'The previews could not be drawn'); }
    return has?.image;
  }
  private idle() {
    const s = this.session, now = performance.now();
    if (s.dirty || s.scriptedRafActive || s.interactiveScrub || !s.renderer.ready || document.hidden) this.quiet = now;
    this.busy = now - this.quiet > 250;
    return this.busy && !s.renderer.isGpuQueueSaturated();
  }
  private async pump() {
    if (this.running) return;
    this.running = true; this.quiet = performance.now();
    let drew = false;
    try {
      while (this.live() && this.asked.size) {
        if (!this.idle()) { await wait(this.busy ? 20 : 120); continue; }
        // What scrolled out of the list since is not made.
        const last = Math.max(...this.asked.values()), all = [...this.asked], [name, at] = all.find(a => a[0] !== SHOWN) ?? all[0]!, key = keyOf(this.session, name);
        this.asked.delete(name);
        const [kind, id] = name.split(' ') as ['film' | 'tap', string], store: Map<string, { key: string; image: HTMLCanvasElement }> = kind === 'film' ? this.films : this.taps;
        if (at < last - 50 || store.get(id)?.key === key || this.failed.has(name + key)) continue;
        // What the page must fetch for the others comes meanwhile.
        for (const [n, t] of all) if (n.startsWith('film ') && t >= last - 50) void this.table(n.slice(5) as FilmId).catch(() => {});
        try {
          const image = kind === 'film' ? await this.onFilm(id as FilmId) : await this.after(id as Tap);
          // The finished view is drawn as always, and comes last: it puts right what the reads before it used.
          drew = name !== SHOWN;
          // Changed meanwhile: the next drawing asks again.
          if (image && key === keyOf(this.session, name)) { store.set(id, { key, image }); this.made(); } else if (!image && name !== SHOWN) this.failed.add(name + key);
        } catch (error) {
          if ((error as Error)?.name === 'AbortError') continue;
          if (this.failed.size > 200) this.failed.clear();
          this.failed.add(name + key); console.warn('Preview', name, error);
        }
        await wait(4);
      }
    } finally {
      this.running = this.busy = false; if (!this.live()) this.asked.clear();
      // The viewer's own buffers, while it is still at rest.
      if (drew) this.session.markDirty();
    }
  }
  private async table(id: FilmId) { const { stock, reflection } = filmDevice(id); if (!reflection) await loadTableQuietly(stock.id); }
  private async onFilm(id: FilmId) {
    await this.table(id);
    const { camera, obs, params, renderer } = this.session, width = Math.round(Math.min(160, Math.max(96, 64 * camera.width / camera.height))), height = Math.max(64, Math.round(width * camera.height / camera.width)), { lens, stock } = filmDevice(id);
    const now = obs.filmDevice && obs.filmDevice !== 'telescope' ? filmDevice(obs.filmDevice).stock : null;
    const shot = await renderer.renderFilmPreview(params, { ...camera, width, height }, { ...obs, filmDevice: id, filmFrameEdition: stock === now ? obs.filmFrameEdition : undefined,
      filmAutomatic: true, filmProgram: 'Auto', filmIndex: undefined, filmAperture: lens.fRange![0], surveyReplay: undefined, filmSeconds: automaticSeconds(id) });
    const c = canvas(shot.width, shot.height);
    c.getContext('2d')!.putImageData(new ImageData(shot.pixels, shot.width, shot.height), 0, 0);
    return c;
  }
  /** A read of the light takes over the viewer's targets: nothing else draws meanwhile. The viewer draws again once, after the last of them. */
  private async alone<T>(job: () => Promise<T>): Promise<T> {
    const s = this.session;
    s.scriptedRafActive = true;
    try { return await job(); } finally { s.scriptedRafActive = false; }
  }
  private async after(tap: Tap) {
    const s = this.session, { camera, obs } = s, height = 64, width = Math.max(64, Math.min(160, Math.round(height * camera.width / camera.height))), c = canvas(width, height), x = c.getContext('2d')!;
    // The viewer's own next picture: read elsewhere, the drawable is empty again.
    if (tap === 'display') return new Promise<HTMLCanvasElement | null>(done => {
      const late = setTimeout(() => { this.waits = undefined; done(null); }, SHOWN_MS);
      this.waits = shown => { clearTimeout(late); this.waits = undefined; x.drawImage(shown, 0, 0, width, height); done(c); };
      s.showAgain();
    });
    const img = x.createImageData(width, height), stock = obs.filmDevice && obs.filmDevice !== 'telescope' ? obs.filmDevice : null;
    if (tap === 'density') {
      if (!stock) return null;
      const print = filmDevice(stock).reflection, film = await s.renderer.readFilmTap();
      for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) for (let k = 0; k < 3; k++) {
        const d = film.data[4 * (Math.floor(j * film.height / height) * film.stride + Math.floor(i * film.width / width)) + k]!;
        img.data[4 * (j * width + i) + k] = 255 * Math.sqrt(print ? d : 10 ** -d);
      }
    } else {
      // Film fits its own gate when it is drawn: the same field here.
      const seen = { ...camera, width, height }, framed = stock ? filmCamera(seen, stock, obs.filmCrop, obs.filmPresentation) : seen;
      const light = await this.alone(() => s.renderer.renderSceneLinearReadback(s.params, framed, { ...obs }, tap));
      // Bright stars may go white: the light between them is what is looked at.
      const some = light.filter((_, i) => i % 7 === 0).sort(), white = some[Math.floor(.995 * (some.length - 1))] || some.at(-1) || 1;
      for (let i = 0; i < width * height; i++) for (let k = 0; k < 3; k++) img.data[i * 4 + k] = 255 * Math.asinh(8 * Math.max(0, light[i + k * width * height]!) / white) / Math.asinh(8);
    }
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    x.putImageData(img, 0, 0);
    return c;
  }
}
