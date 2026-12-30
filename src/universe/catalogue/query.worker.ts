import { answering } from '../../core/workers/spawn';
import type { Call } from '../web/pool';
import { serve } from '../serve';

const scope = self;
const answer = serve((message, transfer) => scope.postMessage(message, { transfer }));
scope.onmessage = answering(({ data }: MessageEvent<Call>) => answer(data));
