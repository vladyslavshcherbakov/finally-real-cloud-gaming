var<private> AXES: array<vec3i, 3> = array<vec3i, 3>(vec3i(1, 0, 0), vec3i(0, 1, 0), vec3i(0, 0, 1));

fn airOutflow(cell: vec3i) -> f32 {
  let ownVelocity = finiteOrZero(textureLoad(velocity, cell, 0).xyz);
  var outflow = 0.0;
  for (var axis = 0; axis < 3; axis++) {
    outflow += faceFlux(cell, cell + AXES[axis], ownVelocity, axis) - faceFlux(cell, cell - AXES[axis], ownVelocity, axis);
  }
  return outflow;
}

fn faceFlux(cell: vec3i, neighbour: vec3i, ownVelocity: vec3f, axis: i32) -> f32 {
  let ownFlux = ownVelocity[axis] * depthCubed(cell);
  if (!isInsideGrid(neighbour)) { return ownFlux; }
  if (isSolid(neighbour)) { return select(0.0, ownFlux, params.isAirCompressible > 0.5 && !isWall(neighbour)); }
  return 0.5 * (ownFlux + finiteOrZero(textureLoad(velocity, neighbour, 0).xyz)[axis] * depthCubed(neighbour));
}

fn depthCubed(cell: vec3i) -> f32 {
  return pow(flowDepthRelativeToFarSlice(f32(cell.z) + 0.5), 3.0);
}
