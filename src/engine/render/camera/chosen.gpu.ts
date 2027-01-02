import { heard, noteFault } from '../../../core/workers/spawn';
import { attemptAsync } from '../../../core/result';
import type { ObsState } from '../../../makers/cosmos/galaxy/obs';
import { transportKey, type BandObservation } from '../../../makers/cosmos/galaxy/spectrum/observation-key';
import type { FlatView } from '../debug-picture/view';
import { sight } from '../picture/projection';
import type { GpuCameraChain, GpuRadianceTarget } from '../picture/screen.gpu';
import { WholeGalaxy } from '../picture/whole-galaxy';
import { Arrivals, type Aim } from './meter/arrivals';
import { worldFills } from './meter/world-fills';
import { LookChain } from './developed/chain.gpu';
import { developedHere, instrumentByItself, type PageInstrument } from './instruments';
import type { PageChain, PageMoment } from './page-chain.gpu';

export interface SeenFrom extends Pick<PageMoment, 'moment' | 'viewerS'>, Aim {}

export interface InstrumentReading { readonly through?: string; readonly opening: boolean; readonly bytes: number; readonly now?: PageChain['reading']; readonly look?: LookChain['reading'] }
type Fit = <Optical, Signal, Developed>(chain: GpuCameraChain<Optical, Signal, Developed>) => void;

export class ChosenInstrument {
  private readonly looks: LookChain;
  private camera?: PageChain;
  private before?: PageChain;
  private coming?: { readonly id: string; chain?: PageChain };
  private fitted?: string;
  private refused?: string;
  private seenKey = '';
  private light?: BandObservation;
  private now!: PageMoment;
  private readonly arrivals = new Arrivals();
  private readonly whole = new WholeGalaxy();
  private readonly awaited = (come: Pick<GpuRadianceTarget, 'swept' | 'solid'>) => this.arrivals.awaitedReading(come);
  private readonly sightOf = (frame: number) => sight(this.view, frame);

  constructor(private readonly device: GPUDevice, private readonly wake: () => void, private readonly stir: () => void, private readonly view: FlatView, private readonly fit: Fit) {
    this.looks = new LookChain(device, wake, stir, this.arrivals);
    this.fit(this.looks);
  }

  get reading(): InstrumentReading {
    const { camera } = this;
    return { through: this.fitted, opening: this.opening, bytes: this.bytes, ...camera ? { now: camera.reading } : { look: this.looks.reading } };
  }
  get opening(): boolean { return !!this.coming; }
  get chain(): PageChain | undefined { return this.camera; }
  get bytes(): number { return this.looks.bytes + (this.camera?.bytes ?? 0) + (this.coming?.chain?.bytes ?? 0); }

  see(obs: BandObservation | undefined, chosen: string | undefined, from: SeenFrom): BandObservation | undefined {
    const { camera, frames, galaxy, moment, viewerS } = from;
    const { bodies } = from, whole = this.whole.seenFrom(camera, frames, galaxy) && !(bodies && worldFills(bodies, camera, frames)), id = chosen ?? instrumentByItself(whole);
    this.arrivals.expect(from);
    this.now = { moment, viewerS, sightOf: this.sightOf, awaited: this.awaited };
    const key = [id, obs && [obs.look, obs.displayGainMult, transportKey(obs)].join()].join('/'), changed = key !== this.seenKey;
    this.seenKey = key;
    const developed = developedHere(id);
    if (developed) {
      this.develop(developed, obs, changed);
      this.looks.aim(from, chosen !== undefined);
    }
    else if (id !== this.fitted) this.open(id, obs);
    else if (changed) this.light = this.camera!.light(obs as ObsState | undefined);
    if (this.camera?.shown) this.letGo();
    if (changed) this.stir();
    return this.light;
  }

  private letGo(): void {
    this.before?.destroy();
    this.before = undefined;
    if (this.looks.bytes) this.looks.destroy();
  }

  destroy(): void {
    this.letGo();
    this.camera?.destroy();
    this.coming?.chain?.destroy();
    this.coming = this.camera = undefined;
  }

  private develop({ id, look }: PageInstrument, obs: BandObservation | undefined, changed: boolean): void {
    if (changed) {
      this.looks.see(obs, look);
      this.light = this.looks.asked?.obs ?? obs;
      if (look) heard(this.looks.open(), 'The look could not be opened');
    }
    this.drop();
    if (this.camera) {
      this.fit(this.looks);
      this.before?.destroy();
      this.camera.destroy();
      this.before = this.camera = undefined;
    }
    this.fitted = id;
  }

  private open(id: string, obs: BandObservation | undefined): void {
    if (this.refused === id) return;
    if (this.coming?.id !== id) {
      this.drop();
      const coming: NonNullable<typeof this.coming> = this.coming = { id };
      heard(attemptAsync(() => import('./page-chain.gpu'), why => ({ kind: 'not-loaded', why: String(why) } as const)).then(loaded => {
        if (this.coming !== coming) return;
        const chain = loaded.ok ? loaded.value.openPageChain(this.device, id, () => this.now, this.wake, this.stir) : undefined;
        if (chain) coming.chain = chain;
        else this.refuse(id, loaded.ok ? `There is no instrument named ${id}` : loaded.error.why);
        this.wake();
      }), 'The instrument could not be opened');
    }
    const chain = this.coming?.chain;
    if (chain?.why) this.refuse(id, chain.why);
    else if (chain?.open) {
      this.coming = undefined;
      if (this.before) this.camera?.destroy();
      else this.before = this.camera;
      this.camera = chain;
      this.fitted = id;
      this.light = chain.light(obs as ObsState | undefined);
      this.fit(chain);
      this.stir();
    }
  }

  private refuse(id: string, why: string): void {
    noteFault(why);
    this.refused = id;
    this.drop();
  }

  private drop(): void {
    this.coming?.chain?.destroy();
    this.coming = undefined;
  }
}
