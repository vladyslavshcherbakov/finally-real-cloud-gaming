//#include base_fog
//#include solid_cells

const IMPULSE_FADE_PER_SECOND = vec3f(0.5, 0.5, 1.2);
const IMPULSE_SHARE_OF_WIND = 0.6;
const EDDY_SHARE_OF_THE_AIR_SPEED_PER_VORTICITY = 0.5;
const EDDIES_PER_NOISE_PERIOD = 4.0;
const NOISE_PERIODS_THROUGH_THE_SCENE = 0.5;
const NOISE_PERIODS_PER_SECOND = 0.1;
const SLOWEST_AIR_WITH_EDDIES = 0.01;

@compute @workgroup_size(WORKGROUP_SIZE_X, WORKGROUP_SIZE_Y, WORKGROUP_SIZE_Z)
fn main(@builtin(global_invocation_id) cellId: vec3u) {
  if (any(cellId >= vec3u(gridSize()))) { return; }
  let cell = vec3i(cellId);
  if (isSolid(cell)) {
    textureStore(impulseOut, cellId, vec4f(impulseOfTheAirAround(cell), 0.0));
    textureStore(velocityOut, cellId, vec4f(0.0));
    return;
  }
  let centre = cellCentre(cellId);
  let newImpulse = alongSurfaces(cell, carriedImpulse(cellId, centre) + windPush(cellId, centre));
  let newVelocity = alongSurfaces(cell, newImpulse + eddyVelocity(cellId, centre, length(newImpulse.xy)) + swirlingAirVelocity(centre));
  textureStore(impulseOut, cellId, vec4f(newImpulse, 0.0));
  textureStore(velocityOut, cellId, vec4f(newVelocity, 0.0));
}

fn impulseOfTheAirAround(cell: vec3i) -> vec3f {
  var impulseSum = vec3f(0.0);
  var airCells = 0.0;
  for (var axis = 0; axis < 3; axis++) {
    for (var side = -1; side <= 1; side += 2) {
      var neighbour = cell;
      neighbour[axis] += side;
      if (!isInsideGrid(neighbour) || isSolid(neighbour)) { continue; }
      impulseSum += textureLoad(impulse, neighbour, 0).xyz;
      airCells += 1.0;
    }
  }
  return impulseSum / max(airCells, 1.0);
}

fn carriedImpulse(cellId: vec3u, centre: vec3f) -> vec3f {
  let departurePoint = centre - textureLoad(velocity, cellId, 0).xyz * stepSeconds();
  let impulseThere = textureSampleLevel(impulse, clampSampler, departurePoint / gridSize(), 0.0).xyz;
  return impulseThere * exp(-(IMPULSE_FADE_PER_SECOND + vec3f(params.damping)) * stepSeconds());
}

fn windPush(cellId: vec3u, centre: vec3f) -> vec3f {
  let wind = windEffect(centre);
  let windReachHere = textureLoad(windReach, cellId, 0);
  return (wind.acceleration * windReachHere.r + wind.vortexAcceleration * windReachHere.b) * stepSeconds() * IMPULSE_SHARE_OF_WIND;
}

fn alongSurfaces(cell: vec3i, airVelocity: vec3f) -> vec3f {
  let ahead = vec3i(sign(airVelocity));
  let isBlocked = vec3<bool>(
    isSolid(clampedToGrid(cell + vec3i(ahead.x, 0, 0))),
    isSolid(clampedToGrid(cell + vec3i(0, ahead.y, 0))),
    isSolid(clampedToGrid(cell + vec3i(0, 0, ahead.z))));
  return select(airVelocity, vec3f(0.0), isBlocked);
}

fn eddyVelocity(cellId: vec3u, centre: vec3f, airSpeed: f32) -> vec3f {
  if (airSpeed < SLOWEST_AIR_WITH_EDDIES) { return vec3f(0.0); }
  let firstPhaseEddy = eddyDirection(centre - textureLoad(fog, cellId, 0).yzw);
  let secondPhaseEddy = eddyDirection(centre - textureLoad(flow, cellId, 0).xyz);
  let eddy = mix(secondPhaseEddy, firstPhaseEddy, firstDetailPhaseWeight());
  return vec3f(eddy, 0.0) * airSpeed * params.vorticityConfinement * EDDY_SHARE_OF_THE_AIR_SPEED_PER_VORTICITY;
}

fn eddyDirection(gridPoint: vec3f) -> vec2f {
  let inScreenHeights = gridPoint.xy / gridSize().xy * vec2f(params.canvasAspect, 1.0);
  let throughTheScene = gridPoint.z / params.gridDepth * NOISE_PERIODS_THROUGH_THE_SCENE + params.elapsedSeconds * NOISE_PERIODS_PER_SECOND;
  let noisePoint = vec3f(inScreenHeights / (params.windRadius * EDDIES_PER_NOISE_PERIOD), throughTheScene);
  return textureSampleLevel(flowNoise, repeatSampler, noisePoint, 0.0).xy * SWIRL_SPEED_SCALE;
}
