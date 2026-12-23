import { EngineBench, noNoise } from './EngineBench.js';
import { openScene, surfaceDepthTexture } from './sceneSurface.js';
import { OffscreenFrameTarget } from '../OffscreenFrameTarget.js';
import { createTexture3D } from '../../Engine/Gpu/gpuResources.js';
import { FogField, FOG_FIELD_KERNELS } from '../../Engine/Field/FogField.js';
import { simulationParams } from '../../Engine/SimulationParams.js';
import { SOLVER_IDS } from '../../Engine/Solvers.js';
import { defaultSettings } from '../../../../Shared/Domain/Entities/Settings.js';

const BLACK = [0, 0, 0];
const WHITE_TEXEL = [255, 255, 255, 255];
const EVEN_FOG_WITHOUT_DETAIL = { quality: 'low', clumps: 0, heightFalloff: 1e6, detail: 0 };

export async function shareOfAWhitePhotoSeen({ gridSize, canvasSize, settings, surfaceMetres, cameraHeightMetres, thickFogBelow }) {
  const bench = await EngineBench.open(FOG_FIELD_KERNELS);
  const { device, kernels } = bench;
  const field = new FogField(device, kernels, { ...noNoise(device), detail: createTexture3D(device, 'no detail noise', [1, 1, 1], 'rgba16float') }, gridSize);
  const sceneDepth = surfaceDepthTexture(device, { surfaceMetresByRow: [surfaceMetres] });
  bench.setParams(simulationParams({
    settings: { ...defaultSettings(SOLVER_IDS), ...EVEN_FOG_WITHOUT_DETAIL, ...settings }, scene: openScene(gridSize, { cameraHeightMetres, lightColor: BLACK }),
    gridSize, cellCount: field.cellCount, canvasAspect: gridSize[0] / gridSize[1],
    elapsedSeconds: 0, driftedMetres: 0, frameIndex: 0, stepSeconds: 0, secondsSinceLight: 0,
  }));
  bench.submit((pass) => field.resetFog(pass));
  if (thickFogBelow) bench.writeVectors(field.fog, ([x, y]) => [isBelow(thickFogBelow, x + 0.5, y + 0.5) ? 1 : 0, 0, 0, 0]);
  bench.submit((pass) => {
    field.measureOpeningFog(pass);
    field.updateShownFog(pass);
  });
  const frame = await picture(bench, field, { photo: whitePhoto(device), depthCodes: sceneDepth }, canvasSize);
  field.destroy();
  bench.close();
  return Array.from({ length: frame.width * frame.height }, (_, pixel) => linearFromSrgb(frame.rgba[pixel * 4] / 255));
}

function isBelow({ rowAtTheLeftEdge, rowsPerColumn }, x, y) {
  return y > rowAtTheLeftEdge + rowsPerColumn * x;
}

async function picture(bench, field, scene, [width, height]) {
  const frameTarget = new OffscreenFrameTarget({ device: bench.device }, width, height);
  const renderer = await bench.createFogRenderer(frameTarget.format);
  renderer.resizeFogLayer(width, height);
  const encoder = bench.device.createCommandEncoder();
  renderer.render(encoder, frameTarget.currentView(), field, scene);
  bench.device.queue.submit([encoder.finish()]);
  return frameTarget.capture();
}

function whitePhoto(device) {
  const photo = device.createTexture({ label: 'white photo', size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  device.queue.writeTexture({ texture: photo }, Uint8Array.from(WHITE_TEXEL), { bytesPerRow: WHITE_TEXEL.length }, [1, 1]);
  return photo;
}

function linearFromSrgb(value) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}
