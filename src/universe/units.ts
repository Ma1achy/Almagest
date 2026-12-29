const ARCSEC_PER_RAD = 648000 / Math.PI;

export const nmgyOfMagnitude = (magnitudeAb: number) => 10 ** (0.4 * (22.5 - magnitudeAb));
export const magnitudeOfNmgy = (nmgy: number) => 22.5 - 2.5 * Math.log10(nmgy);
export const coneArcsec2 = (halfAngleRad: number) => 2 * Math.PI * (1 - Math.cos(halfAngleRad)) * ARCSEC_PER_RAD ** 2;
