let refuse: (() => void) | undefined;

export function keepOffCatalogue(refused: () => void): void { refuse = refused; }

export function requireCatalogueWork(): void { refuse?.(); }
