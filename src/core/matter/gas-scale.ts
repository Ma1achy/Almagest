/** Height over which a gas at rest thins to 1/e, m: RT/(Mg). */
export const gasScaleM = ({ temperatureK, molarKg }: { temperatureK: number; molarKg: number }, gravity: number) => 8.314462618 * temperatureK / (molarKg * gravity);
