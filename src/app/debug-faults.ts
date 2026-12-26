import { type Fault } from '../engine/gpu/context';
import type { PhotometricGalaxyRenderer } from '../engine/renderer';
import { logMessage } from '../core/messages';
import { readLink } from '../ui/history';

type Injection = Fault | 'worker' | 'timeout' | 'numeric' | 'asset' | 'exception' | 'rejection';

declare global {
  interface Window {
    __gpuFault?: (kind: Injection) => void;
  }
}

export function installFaults(renderer: PhotometricGalaxyRenderer) {
  if (!new URLSearchParams(location.search).has('gpuDebug')) return;
  window.__gpuFault = kind => {
    switch (kind) {
      case 'worker': case 'timeout': renderer.restartWorker(); break;
      case 'numeric': renderer.gpu.sanitise(Float32Array.of(NaN, Infinity)); break;
      case 'asset': readLink('#state=invalid', message => logMessage(message, 'warning')); break;
      case 'exception': window.dispatchEvent(new ErrorEvent('error', {message: 'Exception probe'})); break;
      case 'rejection': window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection', {
        promise: Promise.resolve(), reason: 'Rejection probe',
      })); break;
      default: renderer.gpu.inject(kind);
    }
  };
}
