//#include base_fog
//#include solid_cells
//#include hidden_cells
//#include air_outflow

const LARGEST_STABLE_DIFFUSION_STEP = 0.16;
const MOVED_AIR_FADE_SECONDS = 2.0;
const VORTEX_EYE_DISSIPATION_PER_SECOND = 6.0;
const LAST_HAZE_SHARE_OF_BASE_FOG = 0.1;
const LAST_HAZE_MIXING_SPEED_UP = 2.0;
const MOST_SQUEEZED_FOG_PER_BASE_FOG = 2.5;

struct CellMotion {
  centre: vec3f,
  displacement: vec3f,
  departureUvw: vec3f,
}

@compute @workgroup_size(WORKGROUP_SIZE_X, WORKGROUP_SIZE_Y, WORKGROUP_SIZE_Z)
fn main(@builtin(global_invocation_id) cellId: vec3u) {
  if (any(cellId >= vec3u(gridSize()))) { return; }
  let cell = vec3i(cellId);
  if (isHidden(cell)) {
    textureStore(fogOut, cellId, seenNextTo(cell, fog));
    textureStore(flowOut, cellId, seenNextTo(cell, flow));
    return;
  }
  let motion = cellMotion(cellId);
  let carriedFog = textureSampleLevel(fog, clampSampler, motion.departureUvw, 0.0);
  let carriedFlow = textureSampleLevel(flow, clampSampler, motion.departureUvw, 0.0);
  let windReachHere = textureLoad(windReach, cellId, 0);
  let wind = windEffect(motion.centre);
  let movedAir = max(carriedFlow.w * exp(-stepSeconds() / MOVED_AIR_FADE_SECONDS), wind.movedAirShare);
  let density = updatedDensity(cell, carriedFog.r, motion, movedAir, wind.vortexEyeShare, windReachHere);
  textureStore(fogOut, cellId, vec4f(max(density, 0.0), updatedDetailPhaseOffset(carriedFog.yzw, motion, 0.0)));
  textureStore(flowOut, cellId, vec4f(updatedDetailPhaseOffset(carriedFlow.xyz, motion, 0.5), movedAir));
}

fn cellMotion(cellId: vec3u) -> CellMotion {
  let centre = cellCentre(cellId);
  let displacement = textureLoad(velocity, cellId, 0).xyz * stepSeconds();
  return CellMotion(centre, displacement, (centre - displacement) / gridSize());
}

fn updatedDensity(cell: vec3i, carriedDensity: f32, motion: CellMotion, movedAir: f32, vortexEyeShare: f32, windReachHere: vec4f) -> f32 {
  let baseFog = baseFogDensity(motion.centre);
  var density = densityStillInsideTheGrid(carriedDensity, motion, movedAir);
  density = densityAfterExpansion(density, cell, baseFog);
  density = densityAfterCreep(density, cell);
  density = densityAfterReturning(density, baseFog);
  density = densityAfterWakeMixing(density, movedAir, windReachHere, baseFog);
  return densityAfterVortexEye(density, vortexEyeShare);
}

fn densityStillInsideTheGrid(density: f32, motion: CellMotion, movedAir: f32) -> f32 {
  return density * mix(1.0, shareOfPointInsideGrid(motion.centre - motion.displacement), movedAir);
}

fn shareOfPointInsideGrid(point: vec3f) -> f32 {
  let distanceBeyondGrid = max(max(-point, point - gridSize()), vec3f(0.0));
  return clamp(1.0 - max(distanceBeyondGrid.x, max(distanceBeyondGrid.y, distanceBeyondGrid.z)), 0.0, 1.0);
}

fn densityAfterExpansion(density: f32, cell: vec3i, baseFog: f32) -> f32 {
  if (params.isAirCompressible < 0.5) { return density; }
  let expansionPerSecond = airOutflow(cell) / depthCubed(cell);
  return min(density * exp(-expansionPerSecond * stepSeconds()), max(density, baseFog * MOST_SQUEEZED_FOG_PER_BASE_FOG));
}

fn densityAfterCreep(density: f32, cell: vec3i) -> f32 {
  return density + min(params.diffusion * stepSeconds(), LARGEST_STABLE_DIFFUSION_STEP) * densityLaplacian(cell);
}

fn densityLaplacian(cell: vec3i) -> f32 {
  let ownDensity = textureLoad(fog, cell, 0).r;
  return neighbourDensity(cell + vec3i(1, 0, 0), ownDensity) + neighbourDensity(cell - vec3i(1, 0, 0), ownDensity)
    + neighbourDensity(cell + vec3i(0, 1, 0), ownDensity) + neighbourDensity(cell - vec3i(0, 1, 0), ownDensity)
    + neighbourDensity(cell + vec3i(0, 0, 1), ownDensity) + neighbourDensity(cell - vec3i(0, 0, 1), ownDensity) - 6.0 * ownDensity;
}

fn neighbourDensity(neighbour: vec3i, ownDensity: f32) -> f32 {
  let cell = clampedToGrid(neighbour);
  if (isHidden(cell)) { return ownDensity; }
  return textureLoad(fog, cell, 0).r;
}

fn densityAfterReturning(density: f32, baseFog: f32) -> f32 {
  return density + (baseFog - density) * (1.0 - exp(-params.returnRate * stepSeconds()));
}

fn densityAfterWakeMixing(density: f32, movedAir: f32, windReachHere: vec4f, baseFog: f32) -> f32 {
  let shareOfBaseFogLeft = density / max(baseFog, 1e-4);
  let lastHazeSpeedUp = 1.0 + LAST_HAZE_MIXING_SPEED_UP * (1.0 - smoothstep(0.0, LAST_HAZE_SHARE_OF_BASE_FOG, shareOfBaseFogLeft));
  return density * exp(-params.wakeMixing * movedAir * windReachHere.r * windReachHere.g * lastHazeSpeedUp * stepSeconds());
}

fn densityAfterVortexEye(density: f32, vortexEyeShare: f32) -> f32 {
  return density * exp(-VORTEX_EYE_DISSIPATION_PER_SECOND * vortexEyeShare * stepSeconds());
}

fn updatedDetailPhaseOffset(carriedOffset: vec3f, motion: CellMotion, phaseShift: f32) -> vec3f {
  return select(carriedOffset + motion.displacement, vec3f(0.0), phaseRestarted(phaseShift));
}

fn phaseRestarted(phaseShift: f32) -> bool {
  let period = params.detailFlowPeriodSeconds;
  return floor(params.elapsedSeconds / period + phaseShift) != floor((params.elapsedSeconds - stepSeconds()) / period + phaseShift);
}
