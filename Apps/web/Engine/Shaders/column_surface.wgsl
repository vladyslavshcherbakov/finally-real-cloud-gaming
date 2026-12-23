const SURFACE_SAMPLES_PER_COLUMN_SIDE = 8;

fn columnSurfaceMetres(column: vec2u) -> f32 {
  var farthestDepthCode = 0.0;
  for (var i = 0; i < SURFACE_SAMPLES_PER_COLUMN_SIDE * SURFACE_SAMPLES_PER_COLUMN_SIDE; i++) {
    let offsetInColumn = (vec2f(f32(i % SURFACE_SAMPLES_PER_COLUMN_SIDE), f32(i / SURFACE_SAMPLES_PER_COLUMN_SIDE)) + 0.5)
      / f32(SURFACE_SAMPLES_PER_COLUMN_SIDE);
    let canvasUv = (vec2f(column) + offsetInColumn) / gridSize().xy;
    farthestDepthCode = max(farthestDepthCode, textureSampleLevel(sceneDepth, clampSampler, photoUv(canvasUv), 0.0).r);
  }
  return depthMetresFromCode(farthestDepthCode);
}
