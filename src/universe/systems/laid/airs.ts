import type { Gases } from '../air/sea';

interface AirRecord {
  readonly pressurePa: number;
  readonly gases: Gases;
}

// source: NASA NSSDC Planetary and Satellite Fact Sheets, dry mole fractions; nitrogen is the remainder. Giant values refer to the one-bar level; Jupiter's helium is that of the Galileo probe.
export const SOLAR_AIRS: Readonly<Partial<Record<string, AirRecord>>> = {
  Venus: { pressurePa: 9.2e6, gases: { co2: .965, so2: .00015 } },
  Earth: { pressurePa: 101325, gases: { o2: .20946, ar: .00934, co2: .00042, ch4: .00000194 } },
  // source: NASA Mars Fact Sheet, read 2 January 2027, after Curiosity: 95.1 % CO2, 2.59 % N2, 1.94 % Ar, .16 % O2, .06 % CO
  Mars: { pressurePa: 636, gases: { co2: .951, ar: .0194, o2: .0016, co: .0006 } },
  // source: read against the fact sheets on 2 January 2027. Jupiter's helium and methane are those of the Galileo probe (von Zahn et al. 1998, Wong et al. 2004), where the sheet has .102 +- .02 and .003 +- .001
  Jupiter: { pressurePa: 1e5, gases: { h2: .862, he: .136, ch4: .002 } },
  Saturn: { pressurePa: 1e5, gases: { h2: .963, he: .0325, ch4: .0045 } },
  Uranus: { pressurePa: 1e5, gases: { h2: .825, he: .152, ch4: .023 } },
  // source: the sheet's shares add up to 1.005; its helium, .19 +- .032, gives way
  Neptune: { pressurePa: 1e5, gases: { h2: .800, he: .185, ch4: .015 } },
  // source: ESTIMATE, Io's variable SO₂ atmosphere, surface pressure of order 10⁻⁵–10⁻³ Pa; Galileo/UV exosphere observations for Europa and Ganymede (order 10⁻⁷–10⁻⁵ Pa).
  Io: { pressurePa: 1e-4, gases: { so2: 1 } },
  Europa: { pressurePa: 1e-6, gases: { o2: 1 } },
  Ganymede: { pressurePa: 1e-6, gases: { o2: 1 } },
  // source: Huygens GCMS mole fractions under 6.7 km (Niemann et al. 2010, JGR 115, E12006) and HASI pressure (Fulchignoni et al. 2005).
  Titan: { pressurePa: 146700, gases: { ch4: .0565, h2: .00101 } },
  // source: Voyager 2 radio occultation at Triton; New Horizons radio occultation at Pluto. ESTIMATE, volatile gas shares vary with season and altitude.
  Triton: { pressurePa: 1.4, gases: { ch4: .0002 } },
  Pluto: { pressurePa: 1, gases: { ch4: .005, co: .0005 } },
};
