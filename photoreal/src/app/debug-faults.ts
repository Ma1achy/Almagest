import { sanitise, type Fault } from '../photometric/gpu/context';
import type { PhotometricGalaxyRenderer } from '../photometric/renderer';
import { showStatus } from '../status-banner';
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
      case 'numeric': sanitise(Float32Array.of(NaN, Infinity), renderer.gpu.notice); break;
      case 'asset': readLink('#state=invalid', showStatus); break;
      case 'exception': window.dispatchEvent(new ErrorEvent('error', {message: 'Exception probe'})); break;
      case 'rejection': window.dispatchEvent(new PromiseRejectionEvent('unhandledrejection', {
        promise: Promise.resolve(), reason: 'Rejection probe',
      })); break;
      default: renderer.gpu.inject(kind);
    }
  };
}
