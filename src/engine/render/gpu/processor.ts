/** Whether a device draws with the processor alone: SwiftShader in Chrome, llvmpipe on Linux. */
export const drawsByProcessor = (info?: { readonly architecture: string }): boolean => /^(swiftshader|llvmpipe)$/.test(info?.architecture ?? '');
