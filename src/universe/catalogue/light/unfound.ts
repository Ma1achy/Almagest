import { KNOTS } from '../../interface';
import { FADE_IN_MS, LEAST_DEPTH } from './found';
import { unresolved } from '../../sky/index';

const R_BAND_UM = [0.6166];
const roundTo = (value: number, step: number) => Math.round(value / step) * step;

export interface SearchProgress { knownMagnitude: number; goalMagnitude: number; foundNmgy: number; searchedArcsec2: number }
interface FaintLight { byKnotAndBand: Float32Array; rNmgyPerArcsec2: number }

export class UnfoundLight {
  private readonly fainterThan = new Map<number, FaintLight>();
  private asking = false;
  private knownMagnitude = LEAST_DEPTH;
  private goalMagnitude = LEAST_DEPTH;
  private owedNmgyPerArcsec2: number | null = null;
  trouble = '';

  constructor(private readonly sumFainterThan: (magnitude: number) => Promise<Float32Array>, private readonly onChange: () => void) {}

  private lightFainterThan(magnitude: number): FaintLight | undefined {
    const light = this.fainterThan.get(magnitude);
    if (!light && !this.asking) {
      this.asking = true;
      const keep = (byKnotAndBand: Float32Array, rNmgyPerArcsec2: number) => {
        this.fainterThan.set(magnitude, { byKnotAndBand, rNmgyPerArcsec2 });
        this.asking = false;
        this.onChange();
      };
      this.sumFainterThan(magnitude)
        .then(sum => keep(sum, unresolved(sum, KNOTS, R_BAND_UM)[0]!))
        .catch((error: unknown) => {
          this.trouble = `The light of the faint galaxies was not summed: ${error instanceof Error ? error.message : String(error)}`;
          keep(new Float32Array(8 * KNOTS.length), 0);
        });
    }
    return light;
  }

  follow(progress: SearchProgress, elapsedSeconds: number): void {
    const goal = roundTo(progress.goalMagnitude, 0.25);
    const known = roundTo(Math.min(progress.goalMagnitude, Math.max(LEAST_DEPTH, progress.knownMagnitude)), 0.5);
    const beyondGoal = this.lightFainterThan(goal), beyondKnown = beyondGoal && this.lightFainterThan(known);
    if (!beyondKnown || !beyondGoal) return;
    this.goalMagnitude = goal;
    const foundPerArcsec2 = progress.searchedArcsec2 > 0 ? progress.foundNmgy / progress.searchedArcsec2 : 0;
    const target = progress.knownMagnitude >= progress.goalMagnitude ? 0 : Math.max(0, beyondKnown.rNmgyPerArcsec2 - beyondGoal.rNmgyPerArcsec2 - foundPerArcsec2);
    if (target > 0) this.knownMagnitude = known;
    const before = this.owedNmgyPerArcsec2;
    const eased = before === null ? target : before + (target - before) * Math.min(1, 1000 * elapsedSeconds / FADE_IN_MS);
    const invisible = 1e-3 * beyondKnown.rNmgyPerArcsec2;
    this.owedNmgyPerArcsec2 = Math.abs(target - eased) <= invisible ? target : eased;
    if (this.owedNmgyPerArcsec2 !== before) this.onChange();
  }

  light(wavelengthsUm: readonly number[]): { nmgyPerArcsec2: number[]; key: string } {
    const beyondGoal = this.fainterThan.get(this.goalMagnitude), beyondKnown = this.fainterThan.get(this.knownMagnitude);
    if (!beyondGoal) return { nmgyPerArcsec2: wavelengthsUm.map(() => 0), key: '' };
    const owed = this.owedNmgyPerArcsec2 ?? 0, between = beyondKnown ? beyondKnown.rNmgyPerArcsec2 - beyondGoal.rNmgyPerArcsec2 : 0;
    const tooFaint = unresolved(beyondGoal.byKnotAndBand, KNOTS, wavelengthsUm);
    const undrawn = beyondKnown && between > 0 && owed > 0 ? unresolved(beyondKnown.byKnotAndBand, KNOTS, wavelengthsUm) : tooFaint;
    const owedShare = between > 0 ? owed / between : 0;
    return {
      nmgyPerArcsec2: tooFaint.map((light, channel) => light + owedShare * Math.max(0, undrawn[channel]! - light)),
      key: [this.knownMagnitude, this.goalMagnitude, owed.toPrecision(3)].join('/'),
    };
  }
}
