// source: Rushton's kinetics of cone pigment: half gone in steady light of 2e4 trolands (textbook value; Alpern et al. 1971 give 1e4), regrown with a time constant of 117 s (mean of recoveries quoted in Mahroo & Lamb 2022, PMC9796346)
fn cone_gone(gone: f32, trolands: f32, seconds: f32) -> f32 {
  let light = trolands / 20000.0;
  let steady = light / (1.0 + light);
  return steady + (gone - steady) * exp(-seconds * (1.0 + light) / 117.0);
}

// source: rhodopsin loses 1e-7 of itself for each scotopic troland second (Alpern 1971, PMC1350791) and regrows at the limited rate of Mahroo & Lamb (2004): .085 in a minute when all is gone, half of the fastest rate at .2 gone
fn rod_gone(gone: f32, trolands: f32, seconds: f32) -> f32 {
  let left = (1.0 - gone) * exp(-1e-7 * trolands * seconds);
  let bleached = 1.0 - left;
  return bleached * exp(-seconds * 0.0014167 * 1.2 / (bleached + 0.2));
}
