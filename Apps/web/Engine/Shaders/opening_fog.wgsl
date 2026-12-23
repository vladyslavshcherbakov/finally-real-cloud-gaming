//#include base_fog

const LARGEST_HALF_FLOAT = 65000.0;

@compute @workgroup_size(WORKGROUP_SIZE_X, WORKGROUP_SIZE_Y, WORKGROUP_SIZE_Z)
fn main(@builtin(global_invocation_id) column: vec3u) {
  if (any(column.xy >= vec2u(gridSize().xy))) { return; }
  var baseFogMetres = 0.0;
  var sliceNearMetres = 0.0;
  for (var slice = 0u; slice < u32(params.gridDepth); slice++) {
    let cell = vec3u(column.xy, slice);
    let baseFog = baseFogDensity(cellCentre(cell));
    let sliceFarMetres = sliceDepthMetres(f32(slice) + 1.0);
    baseFogMetres += baseFog * (sliceFarMetres - sliceNearMetres);
    let openingPerMeanBaseFog = min(params.openingOpticalDepth * sliceFarMetres / max(baseFogMetres, 1e-4), LARGEST_HALF_FLOAT);
    textureStore(openingFogOut, cell, vec4f(baseFog, openingPerMeanBaseFog, 0.0, 0.0));
    sliceNearMetres = sliceFarMetres;
  }
}
