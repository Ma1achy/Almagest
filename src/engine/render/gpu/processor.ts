export const drawsByProcessor = (info?: { readonly architecture: string }): boolean => /^(swiftshader|llvmpipe)$/.test(info?.architecture ?? '');
