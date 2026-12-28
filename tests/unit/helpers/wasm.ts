import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const modules = new Map<string, WebAssembly.Module>();

export function loadWasmBytes<E = WebAssembly.Exports>(bytes: BufferSource, imports: WebAssembly.Imports = {}): E {
  return new WebAssembly.Instance(new WebAssembly.Module(bytes), imports).exports as unknown as E;
}

export function compileWasmFile(pathOrUrl: string | URL): WebAssembly.Module {
  const path = pathOrUrl instanceof URL ? fileURLToPath(pathOrUrl) : resolve(pathOrUrl);
  let compiled = modules.get(path);
  if (!compiled) {
    compiled = new WebAssembly.Module(readFileSync(path));
    modules.set(path, compiled);
  }
  return compiled;
}

export function loadWasm<E = WebAssembly.Exports>(pathOrUrl: string | URL, imports: WebAssembly.Imports = {}): E {
  return new WebAssembly.Instance(compileWasmFile(pathOrUrl), imports).exports as unknown as E;
}
