import { expect, it } from 'vitest';
import { compileWasm, instantiateWasm, instantiateWasmAsync, instantiateWasmModule } from '../../../../src/core/loading/wasm';

// source: WebAssembly binary format minimal module exporting 1-page memory "memory" and function "two() -> i32 { 2 }"
const MINIMAL_WASM = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7f,
  0x03, 0x02, 0x01, 0x00,
  0x05, 0x03, 0x01, 0x00, 0x01,
  0x07, 0x10, 0x02,
  0x06, 0x6d, 0x65, 0x6d, 0x6f, 0x72, 0x79, 0x02, 0x00,
  0x03, 0x74, 0x77, 0x6f, 0x00, 0x00,
  0x0a, 0x06, 0x01, 0x04, 0x00, 0x41, 0x02, 0x0b,
]);

// source: WebAssembly binary format empty module (no memory export)
const NO_MEMORY_WASM = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);

interface MinimalExports {
  memory: WebAssembly.Memory;
  two(): number;
}

it('compiles and instantiates valid wasm synchronously and asynchronously', async () => {
  const sync = instantiateWasm<MinimalExports>('minimal', MINIMAL_WASM);
  expect(sync.ok).toBe(true);
  if (sync.ok) expect(sync.value.two()).toBe(2);

  const compiled = compileWasm('minimal', MINIMAL_WASM);
  expect(compiled.ok).toBe(true);
  if (compiled.ok) {
    const inst = instantiateWasmModule<MinimalExports>('minimal', compiled.value);
    expect(inst.ok).toBe(true);
    if (inst.ok) expect(inst.value.two()).toBe(2);
  }

  const asyncRes = await instantiateWasmAsync<MinimalExports>('minimal', MINIMAL_WASM);
  expect(asyncRes.ok).toBe(true);
  if (asyncRes.ok) expect(asyncRes.value.two()).toBe(2);
});

it('returns a failed Result for corrupt bytes or missing memory export', async () => {
  const badSync = instantiateWasm('bad', new Uint8Array([1, 2, 3]));
  expect(badSync.ok).toBe(false);

  const noMemSync = instantiateWasm('empty', NO_MEMORY_WASM);
  expect(noMemSync.ok).toBe(false);

  const noMemAsync = await instantiateWasmAsync('empty', NO_MEMORY_WASM);
  expect(noMemAsync.ok).toBe(false);
});
