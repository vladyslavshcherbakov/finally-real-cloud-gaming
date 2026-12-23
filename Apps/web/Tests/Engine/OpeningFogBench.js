import { EngineBench, gridParams, seededRandom } from './EngineBench.js';
import { createTexture3D } from '../../Engine/Gpu/gpuResources.js';
import { FogField, FOG_FIELD_KERNELS } from '../../Engine/Field/FogField.js';

const NOISE_SIZE = [8, 8, 8];
const FARTHEST_DEPTH_CODE = 255;

export async function openingFogOfTheColumns({ gridSize, atSeconds }) {
  const bench = await EngineBench.open(FOG_FIELD_KERNELS);
  const field = new FogField(bench.device, bench.kernels, { flow: clumpyNoise(bench) }, gridSize);
  const sceneDepth = farSurface(bench.device);
  const openingFogByMoment = [];
  for (const elapsedSeconds of atSeconds) {
    bench.setParams({
      ...gridParams(gridSize), elapsedSeconds, openingOpticalDepth: 20, baseSmog: 1, clumps: 0.9, heightFalloffMetres: 90, groundNormalY: 1,
      photoScaleU: 1, photoScaleV: 1, depthCodecNearMetres: 1, depthCodecLogRange: Math.log(1000),
    });
    bench.submit((pass) => field.measureWindReach(pass, sceneDepth));
    const windReach = await bench.readVectors(field.windReach);
    openingFogByMoment.push(windReach.slice(0, field.columnCount).map(([, , , openingFogPerMeanBaseFog]) => openingFogPerMeanBaseFog));
  }
  field.destroy();
  bench.close();
  return openingFogByMoment;
}

function clumpyNoise(bench) {
  const random = seededRandom(5);
  const noise = createTexture3D(bench.device, 'clumpy noise', NOISE_SIZE, 'rgba16float');
  bench.writeVectors(noise, () => [0, 0, 0, random()]);
  return noise;
}

function farSurface(device) {
  const sceneDepth = device.createTexture({ label: 'far surface', size: [1, 1], format: 'r8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  device.queue.writeTexture({ texture: sceneDepth }, Uint8Array.of(FARTHEST_DEPTH_CODE), { bytesPerRow: 1 }, [1, 1]);
  return sceneDepth;
}
