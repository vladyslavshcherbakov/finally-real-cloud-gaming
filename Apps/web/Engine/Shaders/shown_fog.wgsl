//#include fog_code

@compute @workgroup_size(WORKGROUP_SIZE_X, WORKGROUP_SIZE_Y, WORKGROUP_SIZE_Z)
fn main(@builtin(global_invocation_id) cellId: vec3u) {
  if (any(cellId >= vec3u(gridSize()))) { return; }
  var codeAndDetailOffset = vec4f(0.0);
  for (var i = 0; i < 9; i++) {
    let beside = vec2i(i % 3, i / 3) - 1;
    let fogCell = textureLoad(fog, clampedToGrid(vec3i(cellId) + vec3i(beside, 0)), 0);
    codeAndDetailOffset += smoothingWeight(beside) * vec4f(fogCode(fogCell.r), fogCell.yzw);
  }
  textureStore(shownFogOut, cellId, codeAndDetailOffset);
}

fn smoothingWeight(beside: vec2i) -> f32 {
  let weights = 2.0 - abs(vec2f(beside));
  return weights.x * weights.y / 16.0;
}
