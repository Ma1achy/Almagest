// source: PRIOR, linear expansion near 300 K, from memory of handbook tables; of a crystal or rock the mean of its directions, of wood along the grain. What is not here nobody has looked up.
export const EXPANSION_SOURCE = 'PRIOR: linear expansion near 300 K, from memory of handbook tables';
export const EXPANSION_PER_K: Readonly<Record<string, number>> = {
  aluminium: 23.1e-6, steel: 12e-6, iron: 11.8e-6, kamacite: 11.8e-6, copper: 16.5e-6, gold: 14.2e-6, lead: 28.9e-6, niobium: 7.3e-6, titanium: 8.6e-6,
  'window glass': 9e-6, 'solar cell': 2.6e-6, 'oxide coat': 7.5e-6, diamond: 1e-6, carbide: 4e-6, 'amber film': 20e-6, 'grey rubber': 160e-6,
  basalt: 5.4e-6, granite: 8e-6, sandstone: 11e-6, limestone: 8e-6, marble: 7e-6, slate: 9e-6, quartz: 12e-6, salt: 40e-6,
  'early wood': 5e-6, 'late wood': 5e-6, 'oak timber': 5e-6, 'white glaze': 6e-6, 'blue glaze': 6e-6,
  concrete: 10e-6, cement: 10e-6, 'fired clay': 5.5e-6, 'burnt clay': 5.5e-6, 'hard burnt clay': 6e-6,
  'clear ice': 53e-6, 'bubbly ice': 53e-6, 'blue ice': 53e-6, 'old ice': 53e-6,
};
