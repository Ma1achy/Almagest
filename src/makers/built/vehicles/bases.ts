import type { DriveKind, Support, VehicleMedium, VehiclePartKind } from './record';

export type VehicleUse = 'people' | 'freight' | 'work' | 'exploration';
export interface VehicleBase {
  readonly name: string;
  readonly date: string;
  readonly source: string;
  readonly medium: VehicleMedium;
  readonly support: Support['kind'];
  readonly drive: DriveKind;
  readonly uses: readonly VehicleUse[];
  readonly parts: readonly { readonly kind: VehiclePartKind; readonly count: readonly [number, number] }[];
}

const base = (
  name: string, date: string, source: string, medium: VehicleMedium, support: Support['kind'],
  drive: DriveKind, uses: readonly VehicleUse[], count: readonly [number, number],
  fittings: VehicleBase['parts'] = [],
): VehicleBase => ({ name, date, source, medium, support, drive, uses,
  parts: [{ kind: 'frame', count: [1, 1] }, { kind: support, count }, ...fittings] });

export const vehicleBases: readonly VehicleBase[] = [
  base('Raft', 'Ancient', 'Thor Heyerdahl, Early Man and the Ocean, 1978, balsa rafts', 'water', 'hull', 'current', ['freight'], [1, 1]),
  base('Dugout', 'c. 8000 BCE', 'Drents Museum, Pesse canoe', 'water', 'hull', 'muscle', ['people', 'work'], [1, 1]),
  base('Sled', '1888', 'Fridtjof Nansen, The First Crossing of Greenland, 1890, expedition sledges', 'snow', 'runner', 'muscle', ['freight', 'work'], [2, 2]),
  base('Pack train', 'Second millennium BCE', 'Klaas Veenhof, Aspects of Old Assyrian Trade and its Terminology, 1972, donkey caravans', 'ground', 'leg', 'beast', ['freight'], [4, 4]),
  base('Ox cart', 'Fourth millennium BCE', 'Stuart Piggott, The Earliest Wheeled Transport, 1983', 'ground', 'wheel', 'beast', ['freight', 'work'], [2, 4]),
  base('War cart', 'c. 2500 BCE', 'British Museum, Standard of Ur, wheeled cart panels', 'ground', 'wheel', 'beast', ['people'], [4, 4]),
  base('Galley', 'First millennium BCE', 'J. S. Morrison, J. F. Coates and N. B. Rankov, The Athenian Trireme, 2000', 'water', 'hull', 'muscle', ['people'], [1, 1]),
  base('Junk', 'Song dynasty, 960–1279 CE', 'UNESCO Silk Roads, Quanzhou ship', 'water', 'hull', 'wind', ['freight'], [1, 1], [{ kind: 'sail', count: [2, 4] }]),
  base('Caravel', '15th century', 'Richard W. Unger, The Ship in the Medieval Economy, 1980', 'water', 'hull', 'wind', ['freight', 'exploration'], [1, 1], [{ kind: 'sail', count: [2, 4] }]),
  base('Canal boat', '18th century', 'Canal & River Trust, history of the Bridgewater Canal', 'water', 'hull', 'beast', ['freight'], [1, 1]),
  base('Coach', '18th century', 'Science Museum Group, London to York mail coach collection record', 'ground', 'wheel', 'beast', ['people'], [4, 4]),
  base('Steam railway', '1804', 'Amgueddfa Cymru, Penydarren locomotive', 'rail', 'wheel', 'steam', ['freight', 'people'], [4, 12]),
  base('Electric railway', '1879', 'Deutsches Museum, electric railway at the Berlin Industrial Exhibition', 'rail', 'wheel', 'wire', ['freight', 'people'], [4, 12]),
  base('Bicycle', '1880s', 'Science Museum Group, safety bicycle collection', 'ground', 'wheel', 'muscle', ['people'], [2, 2]),
  base('Tram', '1881', 'Historic England, The Preservation of Historic Tramways, electrical traction history', 'rail', 'wheel', 'wire', ['people'], [4, 8]),
  base('Car', '1880s', 'Deutsches Museum, early motorcars collection', 'ground', 'wheel', 'engine', ['people'], [3, 4]),
  base('Lorry', '1890s', 'John Carroll and Peter Davies, The Illustrated Encyclopedia of Trucks, 2007', 'ground', 'wheel', 'engine', ['freight'], [4, 12]),
  base('Tractor', 'Early 20th century', 'Smithsonian National Museum of American History, agricultural tractor collection', 'ground', 'wheel', 'engine', ['work'], [3, 4]),
  base('Hot air balloon', '1783', 'Smithsonian National Air and Space Museum, The Birth of Flight', 'air', 'envelope', 'drift', ['people'], [1, 1]),
  base('Airship', '1852', 'Tom Crouch, Lighter Than Air, 2009, steam-powered dirigible', 'air', 'envelope', 'steam', ['people'], [1, 1], [{ kind: 'screw', count: [1, 1] }]),
  base('Biplane', '1903', 'Smithsonian National Air and Space Museum, first powered airplane collection', 'air', 'wing', 'engine', ['exploration'], [2, 2]),
  base('Airliner', '20th century', 'Smithsonian National Air and Space Museum, America by Air', 'air', 'wing', 'engine', ['people'], [1, 2]),
  base('Glider', '1890s', 'Deutsches Museum, normal soaring apparatus collection', 'air', 'wing', 'glide', ['people', 'exploration'], [1, 2]),
  base('Ferry', '19th century', 'National Museums Liverpool, Mersey ferries collection', 'water', 'hull', 'steam', ['people'], [1, 1]),
  base('Container ship', '1956', 'Marc Levinson, The Box, 2006, first purpose-run container service', 'water', 'hull', 'engine', ['freight'], [1, 1]),
  base('Submarine', 'Late 19th century', 'U.S. Naval History and Heritage Command, early commissioned submarines', 'underwater', 'pressure-hull', 'engine', ['exploration'], [1, 1]),
  base('Snow crawler', 'Mid-20th century', 'Scott Polar Research Institute, Commonwealth Trans-Antarctic Expedition, 1955–58', 'snow', 'track', 'engine', ['freight', 'exploration'], [2, 4]),
  base('Rover', '1971', 'NASA, Apollo 15 Lunar Surface Journal, Lunar Roving Vehicle', 'ground', 'wheel', 'engine', ['exploration'], [4, 4]),
  base('Lander', '1969', 'NASA, Apollo 11 Lunar Surface Journal, descent and landing', 'vacuum', 'landing-leg', 'rocket', ['exploration'], [4, 4]),
];
