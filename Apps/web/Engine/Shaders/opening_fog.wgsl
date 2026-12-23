//#include base_fog
//#include column_surface

const LARGEST_HALF_FLOAT = 65000.0;

fn sliceMetresInFrontOfSurface(slice: u32, surfaceMetres: f32) -> f32 {
  let nearMetres = sliceDepthMetres(f32(slice));
  return max(min(sliceDepthMetres(f32(slice) + 1.0), surfaceMetres) - nearMetres, 0.0);
}

fn openingOpticalDepthPerMeanBaseFog(column: vec2u, surfaceMetres: f32) -> f32 {
  var baseFogMetres = 0.0;
  for (var slice = 0u; slice < u32(params.gridDepth); slice++) {
    let sliceCentre = vec3f(vec2f(column) + 0.5, f32(slice) + 0.5);
    baseFogMetres += baseFogDensity(sliceCentre) * sliceMetresInFrontOfSurface(slice, surfaceMetres);
  }
  return min(params.openingOpticalDepth * fogMetresInFrontOf(surfaceMetres) / max(baseFogMetres, 1e-4), LARGEST_HALF_FLOAT);
}
