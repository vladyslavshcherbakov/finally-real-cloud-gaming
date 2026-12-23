//#include solid_cells

@compute @workgroup_size(WORKGROUP_SIZE_X, WORKGROUP_SIZE_Y, WORKGROUP_SIZE_Z)
fn main(@builtin(global_invocation_id) cellId: vec3u) {
  if (any(cellId >= vec3u(gridSize()))) { return; }
  let cell = vec3i(cellId);
  let cellInFront = clampedToGrid(cell - vec3i(0, 0, 1));
  var newVelocity = vec3f(0.0);
  if (!isSolid(cell)) {
    newVelocity = projectedVelocity(cell);
  } else if (!isSolid(cellInFront)) {
    newVelocity = vec3f(projectedVelocity(cellInFront).xy, 0.0);
  }
  textureStore(velocityOut, cellId, vec4f(newVelocity, 0.0));
}

fn projectedVelocity(cell: vec3i) -> vec3f {
  let ownPressure = pressure[cellIndex(cell)];
  let pressureGradient = vec3f(
    pressureAt(cell + vec3i(1, 0, 0), ownPressure) - pressureAt(cell - vec3i(1, 0, 0), ownPressure),
    pressureAt(cell + vec3i(0, 1, 0), ownPressure) - pressureAt(cell - vec3i(0, 1, 0), ownPressure),
    pressureAt(cell + vec3i(0, 0, 1), ownPressure) - pressureAt(cell - vec3i(0, 0, 1), ownPressure)) * 0.5;
  let relativeDepth = flowDepthRelativeToFarSlice(f32(cell.z) + 0.5);
  let velocityCorrection = pressureGradient * pressureAxisWeights() / (relativeDepth * relativeDepth);
  return finiteOrZero(textureLoad(velocity, cell, 0).xyz - velocityCorrection);
}

fn pressureAt(cell: vec3i, ownPressure: f32) -> f32 {
  if (!isInsideGrid(cell)) { return -ownPressure; }
  if (isSolid(cell)) { return ownPressure; }
  return pressure[cellIndex(cell)];
}
