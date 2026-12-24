/** The sounds of one imagined camera, all made in code. `body`: what is pressed and turned. `screen`: the small beeper. Off at first. */
type Layer = { kind: 'noise' | OscillatorType; at: number; len: number; level: number; from?: number; to?: number; filter?: [BiquadFilterType, number, number]; soft?: number };
interface Sound { group: 'body' | 'screen'; /** Least ms before it may come again. */ thin: number; vary: number; layers: Layer[] }
const beep = (at: number, len: number, hz: number, level: number): Layer => ({ kind: 'square', at, len, level, from: hz, to: hz, filter: ['bandpass', hz * 1.15, 1.6], soft: 2 });
const noise = (at: number, len: number, level: number, hz: number, q: number): Layer => ({ kind: 'noise', at, len, level, filter: ['bandpass', hz, q] });
const tone = (kind: OscillatorType, at: number, len: number, level: number, from: number, to: number): Layer => ({ kind, at, len, level, from, to });
export const SOUNDS = {
  down: { group: 'body', thin: 30, vary: .07, layers: [noise(0, 12, .75, 2300, 1.1), tone('sine', 1, 28, .3, 215, 130)] },
  up: { group: 'body', thin: 30, vary: .07, layers: [noise(0, 20, .8, 3700, 1.3), tone('sine', 0, 14, .1, 340, 250)] },
  detent: { group: 'body', thin: 42, vary: .05, layers: [noise(0, 20, 1, 4300, 2.4), tone('triangle', 0, 18, .2, 1150, 820)] },
  gauge: { group: 'body', thin: 42, vary: .03, layers: [noise(0, 18, .8, 3400, 3), tone('triangle', 0, 20, .24, 1300, 1050)] },
  motor: { group: 'body', thin: 95, vary: .04, layers: [{ ...tone('sawtooth', 0, 110, .13, 148, 162), filter: ['lowpass', 950, .8], soft: 18 }, { ...noise(0, 110, .07, 1500, 1), soft: 18 }] },
  shutter: { group: 'body', thin: 150, vary: .04, layers: [noise(0, 13, .85, 3100, 1), tone('sine', 0, 24, .3, 190, 95), noise(46, 18, .7, 1900, .9), tone('triangle', 48, 30, .06, 2650, 2500)] },
  move: { group: 'screen', thin: 55, vary: 0, layers: [beep(0, 14, 2093, .16)] },
  ok: { group: 'screen', thin: 60, vary: 0, layers: [beep(0, 42, 2637, .17)] },
  back: { group: 'screen', thin: 60, vary: 0, layers: [beep(0, 34, 1760, .17)] },
  no: { group: 'screen', thin: 160, vary: 0, layers: [beep(0, 26, 988, .17), beep(44, 26, 988, .17)] },
  open: { group: 'screen', thin: 80, vary: 0, layers: [beep(0, 20, 1976, .15), beep(26, 24, 2637, .15)] },
  saved: { group: 'screen', thin: 150, vary: 0, layers: [beep(0, 18, 2349, .13), beep(30, 30, 3136, .13)] },
  start: { group: 'screen', thin: 400, vary: 0, layers: [beep(0, 46, 1568, .15), beep(66, 46, 2349, .15), beep(132, 70, 2093, .15)] },
} satisfies Record<string, Sound>;
export type SoundId = keyof typeof SOUNDS;

export class Player {
  private ctx?: AudioContext;
  private out?: GainNode;
  private hiss?: AudioBuffer;
  private last = new Map<string, number>();
  play(id: SoundId, which: 0 | 1 | 2, volume: number) {
    const q: Sound = SOUNDS[id];
    if (!which || (which === 1 && q.group !== 'body') || document.hidden) return;
    try {
      const now = performance.now();
      if (now - (this.last.get(id) ?? -1e9) < q.thin) return;
      this.last.set(id, now);
      if (!this.ctx) {
        this.ctx = new AudioContext(); this.out = this.ctx.createGain(); this.out.connect(this.ctx.destination);
        this.hiss = this.ctx.createBuffer(1, Math.round(this.ctx.sampleRate / 2), this.ctx.sampleRate);
        const d = this.hiss.getChannelData(0); let s = 9173;
        for (let i = 0; i < d.length; i++) { s = s * 16807 % 2147483647; d[i] = s / 1073741823.5 - 1; }
      }
      const ctx = this.ctx, r = () => 1 + (Math.random() * 2 - 1) * q.vary;
      if (ctx.state === 'suspended') void ctx.resume();
      this.out!.gain.value = volume * volume * 1.6;
      for (const l of q.layers) this.layer(ctx, l, ctx.currentTime + .004, r(), r());
    } catch { this.ctx = undefined; /* no sound here */ }
  }
  private layer(ctx: AudioContext, l: Layer, at: number, pitch: number, level: number) {
    const t = at + l.at / 1000, end = t + l.len / 1000, g = ctx.createGain();
    let src: AudioBufferSourceNode | OscillatorNode, last: AudioNode;
    if (l.kind === 'noise') { src = ctx.createBufferSource(); src.buffer = this.hiss!; src.loop = true; }
    else { src = ctx.createOscillator(); src.type = l.kind; src.frequency.setValueAtTime(l.from! * pitch, t); src.frequency.exponentialRampToValueAtTime(l.to! * pitch, end); }
    last = src;
    if (l.filter) { const f = ctx.createBiquadFilter(); f.type = l.filter[0]; f.frequency.value = Math.min(12000, l.filter[1] * pitch); f.Q.value = l.filter[2]; last.connect(f); last = f; }
    const rise = (l.soft ?? .6) / 1000, v = Math.max(1e-4, l.level * level);
    g.gain.setValueAtTime(1e-4, t); g.gain.linearRampToValueAtTime(v, t + rise);
    if (l.soft) { g.gain.setValueAtTime(v, Math.max(t + rise, end - l.soft / 1000)); g.gain.linearRampToValueAtTime(1e-4, end); } else g.gain.exponentialRampToValueAtTime(1e-4, end);
    last.connect(g); g.connect(this.out!); src.start(t); src.stop(end + .005);
  }
}
