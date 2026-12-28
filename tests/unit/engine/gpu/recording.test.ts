import { expect, it, vi } from 'vitest';
import { recording } from './recording';

it('records the specified calls and identifies an unrecorded graphics operation', () => {
  const destroy = vi.fn();
  const device = recording<GPUDevice>({ destroy });
  device.destroy();
  expect(destroy).toHaveBeenCalledOnce();
  expect(() => device.createCommandEncoder()).toThrow("Record the graphics member 'createCommandEncoder'");
});
