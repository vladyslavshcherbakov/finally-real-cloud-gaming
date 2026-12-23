const SURFACE_SAMPLES_PER_COLUMN_SIDE = 8;

@compute @workgroup_size(WORKGROUP_SIZE_X, WORKGROUP_SIZE_Y, WORKGROUP_SIZE_Z)
fn main(@builtin(global_invocation_id) column: vec3u) {
  if (any(column.xy >= vec2u(gridSize().xy))) { return; }
  textureStore(columnSurfaceOut, vec3u(column.xy, 0u), vec4f(farthestSurfaceMetres(column.xy), 0.0, 0.0, 0.0));
}

fn farthestSurfaceMetres(column: vec2u) -> f32 {
  var farthestDepthCode = 0.0;
  for (var i = 0; i < SURFACE_SAMPLES_PER_COLUMN_SIDE * SURFACE_SAMPLES_PER_COLUMN_SIDE; i++) {
    let offsetInColumn = (vec2f(f32(i % SURFACE_SAMPLES_PER_COLUMN_SIDE), f32(i / SURFACE_SAMPLES_PER_COLUMN_SIDE)) + 0.5)
      / f32(SURFACE_SAMPLES_PER_COLUMN_SIDE);
    let canvasUv = (vec2f(column) + offsetInColumn) / gridSize().xy;
    farthestDepthCode = max(farthestDepthCode, textureSampleLevel(sceneDepth, clampSampler, photoUv(canvasUv), 0.0).r);
  }
  return depthMetresFromCode(farthestDepthCode);
}
