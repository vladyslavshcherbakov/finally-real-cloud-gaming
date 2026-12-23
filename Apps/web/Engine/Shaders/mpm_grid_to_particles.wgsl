//#include mpm_particle
//#include particle_cell
//#include solid_cells

const SMALLEST_VOLUME_RATIO = 0.3;
const LARGEST_VOLUME_RATIO = 3.0;
const PRESSURE_FADE_SECONDS = 0.3;
const CELLS_COMPARED_FOR_A_MOVE = 4;
const MOVES_OF_CROWDED_GAS_PER_SECOND = 10.0;
const MASS_DIFFERENCE_THAT_MOVES_GAS = 1.0;

struct AirAround {
  velocity: vec3f,
  affine: mat3x3f,
}

@compute @workgroup_size(WORKGROUP_SIZE_X, WORKGROUP_SIZE_Y, WORKGROUP_SIZE_Z)
fn main(@builtin(global_invocation_id) invocation: vec3u) {
  if (invocation.x >= arrayLength(&particles)) { return; }
  let evenedOut = withoutCrowding(particles[invocation.x].positionAndVolumeRatio, invocation.x);
  let position = evenedOut.xyz;
  let air = airAround(position);
  let newPosition = stoppedAtSurfaces(position, position + air.velocity * stepSeconds());
  particles[invocation.x] = movedParticle(vec4f(newPosition, newVolumeRatio(evenedOut.w, expansionPerSecond(air, position.z))), air.velocity, air.affine);
}

fn withoutCrowding(positionAndVolumeRatio: vec4f, particleNumber: u32) -> vec4f {
  let position = positionAndVolumeRatio.xyz;
  let cell = cellOfParticle(position);
  let hasLeftTheAir = any(position < vec3f(0.0)) || any(position >= gridSize()) || isSolid(cell);
  let isMovePossible = randomFraction(particleNumber * 9781u + u32(params.frameIndex) * 6271u) < 1.0 - exp(-MOVES_OF_CROWDED_GAS_PER_SECOND * stepSeconds());
  if (!hasLeftTheAir && !isMovePossible) { return positionAndVolumeRatio; }
  let roomierCell = emptiestOfRandomCells(particleNumber);
  let isCrowded = gasMass(cell) - gasMass(roomierCell) > MASS_DIFFERENCE_THAT_MOVES_GAS;
  if (isSolid(roomierCell) || !(hasLeftTheAir || isCrowded)) { return positionAndVolumeRatio; }
  return vec4f(vec3f(roomierCell) + randomInCell(vec3i(i32(particleNumber), i32(params.frameIndex), -1)), 1.0);
}

fn emptiestOfRandomCells(particleNumber: u32) -> vec3i {
  var emptiestCell = randomCell(particleNumber, 0);
  for (var attempt = 1; attempt < CELLS_COMPARED_FOR_A_MOVE; attempt++) {
    let cell = randomCell(particleNumber, attempt);
    if (isSolid(cell)) { continue; }
    if (isSolid(emptiestCell) || gasMass(cell) < gasMass(emptiestCell)) { emptiestCell = cell; }
  }
  return emptiestCell;
}

fn randomCell(particleNumber: u32, attempt: i32) -> vec3i {
  return clampedToGrid(vec3i(randomInCell(vec3i(i32(particleNumber), i32(params.frameIndex), attempt)) * gridSize()));
}

fn gasMass(cell: vec3i) -> f32 {
  return textureLoad(velocity, cell, 0).w;
}

fn airAround(position: vec3f) -> AirAround {
  let stencil = quadraticStencil(position);
  var air = AirAround(vec3f(0.0), mat3x3f(vec3f(0.0), vec3f(0.0), vec3f(0.0)));
  for (var node = 0; node < 27; node++) {
    let nodeOffset = stencilNodeOffset(node);
    let weightedVelocity = stencilWeight(stencil, nodeOffset) * textureLoad(velocity, clampedToGrid(stencil.lowerNode + nodeOffset), 0).xyz;
    let toNode = STENCIL_SLOPE * (vec3f(nodeOffset) - stencil.offsetFromLowerNode);
    air.velocity += weightedVelocity;
    air.affine += mat3x3f(weightedVelocity * toNode.x, weightedVelocity * toNode.y, weightedVelocity * toNode.z);
  }
  return air;
}

fn stoppedAtSurfaces(start: vec3f, end: vec3f) -> vec3f {
  var position = start;
  for (var axis = 0; axis < 3; axis++) {
    var moved = position;
    moved[axis] = end[axis];
    if (!isSolid(cellOfParticle(moved))) { position = moved; }
  }
  return position;
}

fn expansionPerSecond(air: AirAround, gridZ: f32) -> f32 {
  let volumeGrowthPerSlice = 3.0 * params.sliceLogRange / params.gridDepth;
  let growthAhead = select(0.0, volumeGrowthPerSlice, sliceDepthMetres(gridZ) > NEAREST_FLOW_DEPTH_METRES);
  return air.affine[0].x + air.affine[1].y + air.affine[2].z + air.velocity.z * growthAhead;
}

fn newVolumeRatio(volumeRatio: f32, expansion: f32) -> f32 {
  let expanded = volumeRatio * exp(expansion * stepSeconds());
  let faded = 1.0 + (expanded - 1.0) * exp(-stepSeconds() / PRESSURE_FADE_SECONDS);
  return clamp(faded, SMALLEST_VOLUME_RATIO, LARGEST_VOLUME_RATIO);
}
