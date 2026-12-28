import { expect, it } from 'vitest';
import { createContext, runInContext } from 'node:vm';
import { recordDevice } from '../../../../../tools/cli/inspect/record.mjs';
import { shader } from '../../../../../tools/cli/inspect/shader.mjs';

it('runs a shader on the device that supplied it to the page', async () => {
  const submitted = [];
  class Device {
    createShaderModule({code}) { return code; }
    pushErrorScope() {}
    popErrorScope() { return null; }
    createComputePipelineAsync({compute}) { return compute; }
    createCommandEncoder() {
      const pass = { setPipeline(value) { this.pipeline = value; }, dispatchWorkgroups() {}, end() {} };
      return { beginComputePass: () => pass, finish: () => pass.pipeline };
    }
    queue = { submit: commands => submitted.push([this, ...commands]) };
  }
  const page = createContext({
    GPUDevice: Device, GPUBuffer: class {}, GPUTexture: class {}, Worker: class {},
    PerformanceObserver: class { observe() {} },
  });
  const host = { profiled: { evaluate: (fn, input) => runInContext('(' + fn.toString() + ')', page)(input) } };
  await host.profiled.evaluate(recordDevice);
  const code = '@compute @workgroup_size(1) fn main() {}';
  const first = new Device(), second = new Device();
  for (const device of [first, first, second]) device.createShaderModule({label:'probe', code});
  expect((await shader(host, 'soft', ['list'], {})).kernels).toEqual(['probe','probe#2']);
  expect((await shader(host, 'soft', ['text','probe'], {})).code).toEqual(code);
  await shader(host, 'soft', ['run','probe#2'], {with:'package.json'});
  expect(submitted).toEqual([[second, {module:code, entryPoint:'main'}]]);
  expect(submitted[0][0]).toBe(second);
});
