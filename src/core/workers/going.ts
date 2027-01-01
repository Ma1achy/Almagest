import { profileMs } from '../tape/profile';
import { nextTurn } from './turn';
import { heard } from './spawn';

// source: OURS, work of the worker that makes the pictures: each picture gives it a share, and between pictures it goes on while nothing else waits
const BESIDE_MS = 4;

export class Going<T> {
  private run?: Generator<void, T>;
  private made?: { readonly value: T };
  private beside = false;
  constructor(private readonly wake: () => void) {}

  get open() { return !!this.run || !!this.made; }
  begin(run: Generator<void, T>) { this.run = run; }

  go(ms: number): { readonly value: T } | undefined {
    this.advance(ms);
    const { made } = this;
    if (!made && !this.beside) heard(this.goBeside(), 'Work between pictures');
    this.made = undefined;
    return made;
  }

  private advance(ms: number) {
    const endMs = profileMs() + ms;
    while (this.run) {
      const step = this.run.next();
      if (step.done) { this.run = undefined; this.made = { value: step.value }; }
      if (profileMs() >= endMs) return;
    }
  }

  private async goBeside() {
    this.beside = true;
    try {
      while (this.run) { await nextTurn(); this.advance(BESIDE_MS); }
    } finally { this.beside = false; }
    if (this.made) this.wake();
  }
}
