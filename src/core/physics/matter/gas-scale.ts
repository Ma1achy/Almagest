export const gasScaleM = ({ temperatureK, molarKg }: { temperatureK: number; molarKg: number }, gravityMS2: number) => 8.314462618 * temperatureK / (molarKg * gravityMS2);
