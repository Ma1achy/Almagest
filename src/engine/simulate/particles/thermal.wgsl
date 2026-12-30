// source: CODATA 2018 Stefan–Boltzmann constant in W/(m² K⁴).
const PARTICLE_STEFAN_WM2K4: f32 = 5.670374419184432e-8;

// source: Incropera et al., Fundamentals of Heat and Mass Transfer, lumped capacitance including convection and net radiation.
fn particle_exchange_rate(ambient_k: f32, excess_k: f32, convection_wm2k: f32, radiant_wm2k4: f32, capacity_jm2k: f32) -> f32 {
  let temperature_k: f32 = ambient_k + excess_k;
  let conductance_wm2k: f32 = convection_wm2k + radiant_wm2k4 * (temperature_k + ambient_k)
    * (temperature_k * temperature_k + ambient_k * ambient_k);
  return conductance_wm2k / capacity_jm2k;
}

// source: fourth-order Runge–Kutta in log temperature excess; exact exponential for constant conductance.
fn particle_temperature(initial_k: f32, ambient_k: f32, age_s: f32, convection_wm2k: f32, emissivity: f32, capacity_jm2k: f32) -> f32 {
  let radiant_wm2k4: f32 = emissivity * PARTICLE_STEFAN_WM2K4;
  let settled_rate: f32 = particle_exchange_rate(ambient_k, 0.0, convection_wm2k, radiant_wm2k4, capacity_jm2k);
  if (settled_rate == 0.0) {
    // source: direct integration of dT/dt = -εσT⁴/C in the zero-temperature vacuum limit.
    return initial_k * pow(1.0 + 3.0 * radiant_wm2k4 * initial_k * initial_k * initial_k * age_s / capacity_jm2k, -1.0 / 3.0);
  }
  var excess_k: f32 = initial_k - ambient_k;
  var left_s: f32 = age_s;
  for (var step: u32 = 0u; step < 16u; step = step + 1u) {
    let first: f32 = particle_exchange_rate(ambient_k, excess_k, convection_wm2k, radiant_wm2k4, capacity_jm2k);
    let variation: f32 = abs(first - settled_rate);
    var dt_s: f32 = left_s;
    if (dt_s * variation > 0.25) { dt_s = 0.25 / variation; }
    let second: f32 = particle_exchange_rate(ambient_k, excess_k * exp(-0.5 * dt_s * first), convection_wm2k, radiant_wm2k4, capacity_jm2k);
    let third: f32 = particle_exchange_rate(ambient_k, excess_k * exp(-0.5 * dt_s * second), convection_wm2k, radiant_wm2k4, capacity_jm2k);
    let last: f32 = particle_exchange_rate(ambient_k, excess_k * exp(-dt_s * third), convection_wm2k, radiant_wm2k4, capacity_jm2k);
    excess_k = excess_k * exp(-dt_s / 6.0 * (first + 2.0 * second + 2.0 * third + last));
    left_s = left_s - dt_s;
    if (left_s <= 0.0) { break; }
  }
  return ambient_k + excess_k * exp(-left_s * settled_rate);
}
