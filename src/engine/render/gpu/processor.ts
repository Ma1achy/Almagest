export const drawsByProcessor = (info?: { readonly architecture: string }): boolean => /^(swiftshader|llvmpipe)$/.test(info?.architecture ?? '');
// source: a device that does not say what it is, as the twin's, is asked for no numbers
export const makesOnChip = (info?: { readonly architecture: string }): boolean => !!info && !drawsByProcessor(info);
