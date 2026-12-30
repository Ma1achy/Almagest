import { Forecast } from '../../run/level/forecast';
import { extrapolateCamera } from '../camera/flight/motion';
import { cameraPlace, flyBy, jumped, type CameraState } from '../camera/flight/state';

export const makeForecast = () => new Forecast<CameraState>({ cameraPlace, flyBy, jumped, extrapolateCamera });
