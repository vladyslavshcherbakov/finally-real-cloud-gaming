//#include extinction

const FARTHEST_WEAKENING_BEFORE_THE_WIND_BUILDS_UP = 0.4;
const SECONDS_OF_FULL_WIND_TO_BUILD_UP = 2.0;
const SECONDS_OF_STILL_AIR_TO_SETTLE = 4.0;
const MOVED_AIR_SHARE_OF_STILL_AIR = 0.02;
const NEAREST_SLICE = 0u;
const COLUMN_OPTICAL_DEPTH_CLEARED_AT_THE_PLAIN_RATE = 15.0;

@compute @workgroup_size(WORKGROUP_SIZE_X, WORKGROUP_SIZE_Y, WORKGROUP_SIZE_Z)
fn main(@builtin(global_invocation_id) column: vec3u) {
  if (any(column.xy >= vec2u(gridSize().xy))) { return; }
  let airEndMetres = textureLoad(airEnd, vec3u(column.xy, 0u), 0).r;
  let clearingSpeedUp = max(1.0, columnOpticalDepth(column.xy, airEndMetres) / COLUMN_OPTICAL_DEPTH_CLEARED_AT_THE_PLAIN_RATE);
  let buildUp = updatedWindBuildUp(column.xy);
  storeWindReachOfEachSlice(column.xy, airEndMetres, buildUp, clearingSpeedUp);
}

fn columnOpticalDepth(column: vec2u, airEndMetres: f32) -> f32 {
  var fogMetres = 0.0;
  var sliceNearMetres = 0.0;
  for (var slice = 0u; slice < u32(params.gridDepth); slice++) {
    let sliceFarMetres = min(sliceDepthMetres(f32(slice) + 1.0), airEndMetres);
    fogMetres += textureLoad(fog, vec3u(column, slice), 0).r * max(sliceFarMetres - sliceNearMetres, 0.0);
    sliceNearMetres = sliceFarMetres;
  }
  return fogMetres * extinctionPerBaseFog((vec2f(column) + 0.5) / gridSize().xy, airEndMetres);
}

fn updatedWindBuildUp(column: vec2u) -> f32 {
  let columnIndex = column.y * u32(params.gridWidth) + column.x;
  let movedAirInFront = textureLoad(flow, vec3u(column, NEAREST_SLICE), 0).w;
  let buildUpPerSecond = select(
    movedAirInFront / SECONDS_OF_FULL_WIND_TO_BUILD_UP,
    -1.0 / SECONDS_OF_STILL_AIR_TO_SETTLE,
    movedAirInFront < MOVED_AIR_SHARE_OF_STILL_AIR);
  let storedBuildUp = windBuildUp[columnIndex];
  let buildUpBefore = select(0.0, storedBuildUp, isFiniteNumber(storedBuildUp));
  let buildUpNow = clamp(buildUpBefore + buildUpPerSecond * stepSeconds(), 0.0, 1.0);
  windBuildUp[columnIndex] = buildUpNow;
  return buildUpNow;
}

fn storeWindReachOfEachSlice(column: vec2u, airEndMetres: f32, buildUp: f32, clearingSpeedUp: f32) {
  let farthestWeakening = FARTHEST_WEAKENING_BEFORE_THE_WIND_BUILDS_UP * (1.0 - buildUp);
  for (var slice = 0u; slice < u32(params.gridDepth); slice++) {
    let shareOfTheWayToTheSurface = clamp(sliceDepthMetres(f32(slice) + 0.5) / fogMetresInFrontOf(airEndMetres), 0.0, 1.0);
    let isInFrontOfTheSurface = select(0.0, 1.0, sliceDepthMetres(f32(slice)) < airEndMetres);
    let reach = (1.0 - farthestWeakening * shareOfTheWayToTheSurface) * isInFrontOfTheSurface;
    textureStore(windReachOut, vec3u(column, slice), vec4f(reach, clearingSpeedUp, isInFrontOfTheSurface, 0.0));
  }
}
