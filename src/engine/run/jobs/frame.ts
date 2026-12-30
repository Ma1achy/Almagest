import { attempt } from '../../../core/result';
import { recordBuild } from '../../../core/runtime/build';
import { spawn } from '../../../core/workers/spawn';
import { browserShelf } from '../memory/shelf';
import { shareShelf, type WorkPort, type WorkState } from '../memory/port';

type FrameMessage<Reading, Opening> = Reading | { opened: Opening } | { refused: string } | { wake: true; news?: unknown; behind?: boolean };

const isTransferablePort = (port: unknown): port is MessagePort =>
  typeof MessagePort !== 'undefined' ? port instanceof MessagePort : typeof (port as { close?: unknown } | undefined)?.close === 'function';

export class FrameWorker<Reading extends { reading: unknown; coarse: boolean }, Opening> {
  readonly worker: Worker;
  private shelfPort?: MessagePort;
  private receiver?: (message: FrameMessage<Reading, Opening>) => void;
  private refused?: string;
  private pending = false;
  private discard = false;

  constructor(private readonly parts: { worker(): Worker; learn(news: unknown): void }) {
    this.worker = spawn('Bare', () => parts.worker(), refused => this.receive({ refused }));
    this.worker.onmessage = ({ data }: MessageEvent<FrameMessage<Reading, Opening>>) => this.receive(data);
  }

  private receive(message: FrameMessage<Reading, Opening>) {
    if ('refused' in message) this.refused = message.refused;
    if ('reading' in message && !message.coarse) this.pending = false;
    if (this.discard && 'reading' in message) {
      this.discard = this.pending;
      if (!this.pending) this.receiver?.({ wake: true });
      return;
    }
    if (this.receiver) this.receiver(message);
    else if ('wake' in message && message.news) this.parts.learn(message.news);
  }

  attach(receiver: (message: FrameMessage<Reading, Opening>) => void) {
    this.receiver = receiver;
    if (this.refused) receiver({ refused: this.refused });
  }

  detach() {
    this.receiver = undefined;
    this.discard = this.pending;
  }

  get draining() { return this.discard; }

  control(state: WorkState) {
    const sent = attempt(() => this.shelfPort?.postMessage({ state }), cause => ({ kind: 'work-control', cause } as const));
    if (!sent.ok) this.receive({ refused: 'Cannot change the worker state. ' + String(sent.error.cause) });
  }

  send(request: object, state?: WorkState) {
    let ports: MessageChannel | undefined;
    const sent = attempt(() => {
      const shelf = !this.shelfPort && browserShelf(), build = shelf && recordBuild();
      if (!this.shelfPort && (shelf && build || state)) {
        const channel = new MessageChannel();
        if (isTransferablePort(channel.port2)) {
          ports = channel;
          if (shelf && build) shareShelf(ports.port1, shelf, build);
          const link: WorkPort = { shelfPort: ports.port2, savedWork: !!build, workState: state };
          this.worker.postMessage({ ...request, ...link }, [ports.port2]);
          this.shelfPort = ports.port1;
        } else {
          this.worker.postMessage(state ? { ...request, workState: state } : request);
        }
      } else this.worker.postMessage(request);
    }, cause => ({ kind: 'frame-copy', cause } as const));
    if (!sent.ok) {
      ports?.port1.close?.();
      ports?.port2.close?.();
    }
    this.pending = sent.ok;
    return sent;
  }

  close() {
    this.shelfPort?.close?.();
    this.worker.terminate();
  }
}
