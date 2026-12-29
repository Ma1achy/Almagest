import { vi } from 'vitest';

export const later = () => new Promise(r => setTimeout(r, 1));

export function simulateDeadlines() {
  return vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
    const expiry = new AbortController();
    setTimeout(() => expiry.abort(), ms);
    return expiry.signal;
  });
}
