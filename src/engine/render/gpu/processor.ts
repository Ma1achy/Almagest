interface Maker { readonly vendor?: string; readonly architecture?: string }
export const drawsByProcessor = (info?: Maker): boolean => /^(swiftshader|llvmpipe)$/.test(info?.architecture ?? '');
// source: tools/cli/twin/device.mjs, the twin keeps what it is given and draws nothing
export const drawsNothing = (info?: Maker): boolean => info?.vendor === 'twin';
// source: a device that does not say what it is, or that draws nothing, is asked for no numbers
export const makesOnChip = (info?: Maker): boolean => !!info && !drawsByProcessor(info) && !drawsNothing(info);
