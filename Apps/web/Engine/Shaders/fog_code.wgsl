const FOG_AS_THIN_AS_CLEAR_AIR = 0.005;

fn fogCode(density: f32) -> f32 { return log2(density + FOG_AS_THIN_AS_CLEAR_AIR); }

fn densityFromFogCode(code: f32) -> f32 { return exp2(code) - FOG_AS_THIN_AS_CLEAR_AIR; }
