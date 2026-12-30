import type { WorkletCommand, WorkletMeter } from './protocol';
import { applyPackedScene, makeMixer, mixBlock, setMixerClock, setMixerExposure, setMixerOutput, turnMixerHead } from './mixer.hot';
import { layStrip } from './strips/cache.hot';

declare const sampleRate: number;
declare abstract class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor();
  abstract process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;

class Ears extends AudioWorkletProcessor {
  private readonly mixer = makeMixer(sampleRate);
  constructor() {
    super();
    this.mixer.masterGain = 0;
    this.port.onmessage = ({ data }: MessageEvent<WorkletCommand>) => { this.take(data); };
  }

  private take(told: WorkletCommand): void {
    const { mixer } = this;
    switch (told.type) {
      case 'scene': {
        const { secLo, secMid, secHi, fracS } = told.clock;
        setMixerClock(mixer, secLo, secMid, secHi, fracS, told.pace, 1);
        return applyPackedScene(mixer, told.scene, 0);
      }
      case 'strip': {
        const { row, owner, secLo, secMid, secHi, part, samples } = told.strip;
        return layStrip(mixer.strips, row, owner, secLo, secMid, secHi, part, samples);
      }
      case 'ears': return turnMixerHead(mixer, told.facing.forward, told.facing.up);
      case 'output': return setMixerOutput(mixer, told.output);
      case 'exposure': return setMixerExposure(mixer, told.referenceSplDb, Number(told.held));
      case 'master': mixer.targetMasterGain = told.gain; return;
      case 'meter': {
        const { lastSplDb: splDb, lastLeftSplDb: leftSplDb, lastRightSplDb: rightSplDb, referenceSplDb } = mixer.limiter;
        this.port.postMessage({ splDb, leftSplDb, rightSplDb, referenceSplDb, activeVoices: mixer.activeVoiceCount, opsLastBlock: mixer.opsLastBlock, sampleRate: mixer.sampleRate } satisfies WorkletMeter);
      }
    }
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0];
    const left = out?.[0];
    if (left) mixBlock(this.mixer, left, out[1] ?? left, left.length);
    return true;
  }
}
registerProcessor('almagest-ears', Ears);
