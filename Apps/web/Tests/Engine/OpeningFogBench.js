import { EngineBench, gridParams, seededRandom } from './EngineBench.js';
import { createTexture3D } from '../../Engine/Gpu/gpuResources.js';
import { FogField, FOG_FIELD_KERNELS } from '../../Engine/Field/FogField.js';

const NOISE_SIZE = [8, 8, 8];

export async function openingFogOfTheCells({ gridSize, atSeconds }) {
  const bench = await EngineBench.open(FOG_FIELD_KERNELS);
  const field = new FogField(bench.device, bench.kernels, { flow: clumpyNoise(bench) }, gridSize);
  const openingFogByMoment = [];
  for (const elapsedSeconds of atSeconds) {
    bench.setParams({
      ...gridParams(gridSize), elapsedSeconds, openingOpticalDepth: 20, baseSmog: 1, clumps: 0.9, heightFalloffMetres: 90, groundNormalY: 1,
    });
    bench.submit((pass) => field.measureOpeningFog(pass));
    openingFogByMoment.push(await bench.readVectors(field.openingFog));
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
