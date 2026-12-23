import { halfFloatBits } from '../../Engine/Gpu/gpuResources.js';
import { SceneDescription } from '../../../../Shared/Domain/Entities/SceneDescription.js';
import { FOG_REACH_METRES } from './gridMeasurements.mjs';

const NEAREST_DEPTH_METRES = 1;
const FARTHEST_DEPTH_METRES = 1000;
const DEPTH_CODE_BYTES = 2;
const DEPTH_PIXELS_PER_CELL = 16;
const CAMERA_FAR_ABOVE_THE_GROUND_METRES = 1000;

export function openScene([width, height], { cameraHeightMetres = CAMERA_FAR_ABOVE_THE_GROUND_METRES, lightColor = [1, 1, 1] } = {}) {
  return {
    description: new SceneDescription({
      id: 'open', width, height, fovYDegrees: 60, depthNearMetres: NEAREST_DEPTH_METRES, depthFarMetres: FARTHEST_DEPTH_METRES,
      groundNormal: [0, 1, 0], groundOffsetMetres: cameraHeightMetres, sunDirection: [0, 1, 0],
    }),
    measurements: { fogReachMetres: FOG_REACH_METRES, sunColor: lightColor, skyColor: lightColor, groundColor: lightColor },
  };
}

export function surfaceDepthTexture(device, { surfaceMetresByRow = [FARTHEST_DEPTH_METRES], surfaceMetresByColumn }) {
  const depthCodes = (surfaceMetresByColumn ?? surfaceMetresByRow).flatMap((surfaceMetres) => Array(DEPTH_PIXELS_PER_CELL).fill(depthCode(surfaceMetres)));
  const size = surfaceMetresByColumn ? [depthCodes.length, 1] : [1, depthCodes.length];
  const sceneDepth = device.createTexture({ label: 'surface', size, format: 'r16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  device.queue.writeTexture({ texture: sceneDepth }, Uint16Array.from(depthCodes, halfFloatBits), { bytesPerRow: size[0] * DEPTH_CODE_BYTES }, size);
  return sceneDepth;
}

function depthCode(surfaceMetres) {
  return Math.log(surfaceMetres / NEAREST_DEPTH_METRES) / Math.log(FARTHEST_DEPTH_METRES / NEAREST_DEPTH_METRES);
}
