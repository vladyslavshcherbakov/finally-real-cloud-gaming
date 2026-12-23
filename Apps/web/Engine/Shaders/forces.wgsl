//#include base_fog

const PULL_TOWARD_SWIRLING_AIR_PER_SECOND = vec3f(0.75, 0.75, 3.0);
const SHORTEST_STEP_SECONDS = 1e-4;

fn vorticityLengthAt(cell: vec3i) -> f32 {
  return textureLoad(vorticity, clampedToGrid(cell), 0).w;
}

fn vorticityConfinement(cell: vec3i, cellId: vec3u) -> vec3f {
  let towardStrongerSwirl = vec3f(
    vorticityLengthAt(cell + vec3i(1, 0, 0)) - vorticityLengthAt(cell - vec3i(1, 0, 0)),
    vorticityLengthAt(cell + vec3i(0, 1, 0)) - vorticityLengthAt(cell - vec3i(0, 1, 0)),
    vorticityLengthAt(cell + vec3i(0, 0, 1)) - vorticityLengthAt(cell - vec3i(0, 0, 1)));
  let gradientLength = length(towardStrongerSwirl);
  if (gradientLength < 1e-5) { return vec3f(0.0); }
  return params.vorticityConfinement * cross(towardStrongerSwirl / gradientLength, textureLoad(vorticity, cellId, 0).xyz);
}

fn pullThatHoldsVortices(gridPoint: vec3f, airVelocity: vec3f) -> vec3f {
  if (params.isAirCompressible < 0.5) { return vec3f(0.0); }
  let screenVelocity = airVelocity.xy / gridSize().xy * vec2f(params.canvasAspect, 1.0);
  var pull = vec2f(0.0);
  for (var i = 0; i < i32(params.vortexCount); i++) { pull += pullIntoACircle(params.vortices[i], gridPoint, screenVelocity); }
  return vec3f(screenVectorInCells(pull), 0.0);
}

fn pullIntoACircle(vortex: VortexParams, gridPoint: vec3f, screenVelocity: vec2f) -> vec2f {
  let fromCentre = fromVortexCentre(vortex, gridPoint);
  let distanceToCentre = max(length(fromCentre), 1e-3);
  let outward = fromCentre / distanceToCentre;
  let alongTheCircle = vec2f(-outward.y, outward.x);
  let circlingSpeed = dot(screenVelocity, alongTheCircle);
  let turnInAStep = clamp(circlingSpeed / distanceToCentre * stepSeconds(), -1.0, 1.0);
  let velocityChange = -circlingSpeed * (sin(turnInAStep) * outward + (1.0 - cos(turnInAStep)) * alongTheCircle);
  return velocityChange / max(stepSeconds(), SHORTEST_STEP_SECONDS) * min(vortex.strength, 1.0) * vortexShareInReach(vortex, distanceToCentre / vortex.radius);
}

@compute @workgroup_size(WORKGROUP_SIZE_X, WORKGROUP_SIZE_Y, WORKGROUP_SIZE_Z)
fn main(@builtin(global_invocation_id) cellId: vec3u) {
  if (any(cellId >= vec3u(gridSize()))) { return; }
  let centre = cellCentre(cellId);
  let cellVelocity = textureLoad(velocity, cellId, 0).xyz;
  let pullTowardSwirlingAir = (swirlingAirVelocity(centre) - cellVelocity) * PULL_TOWARD_SWIRLING_AIR_PER_SECOND;
  let wind = windEffect(centre);
  let windReachHere = textureLoad(windReach, cellId, 0);
  let acceleration = wind.acceleration * windReachHere.r + wind.vortexAcceleration * windReachHere.b + pullTowardSwirlingAir - cellVelocity * params.damping
    + vorticityConfinement(vec3i(cellId), cellId) + pullThatHoldsVortices(centre, cellVelocity);
  textureStore(accelerationOut, cellId, vec4f(acceleration, 0.0));
}
