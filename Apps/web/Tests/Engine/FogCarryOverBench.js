import { EngineBench, gridParams, noNoise } from './EngineBench.js';
import { FogField, FOG_FIELD_KERNELS } from '../../Engine/Field/FogField.js';

const FULL_FOG = 1;

export async function fogCarriedOver({ previousGrid, previousCrop, grid, crop, baseFog, clearedCells, movedDetail }) {
  const bench = await EngineBench.open(FOG_FIELD_KERNELS.filter((spec) => spec.shader === 'fog_carry_over'));
  const noise = noNoise(bench.device);
  const previousField = new FogField(bench.device, bench.kernels, noise, previousGrid);
  const field = new FogField(bench.device, bench.kernels, noise, grid);
  const clearedCellNames = new Set(clearedCells.map(String));
  bench.writeVectors(previousField.fog, ([x, y]) => [clearedCellNames.has(String([x, y])) ? 0 : FULL_FOG, ...movedDetail]);
  bench.writeVectors(previousField.flow, () => [...movedDetail, 0]);
  bench.setParams({
    ...gridParams(grid), baseSmog: baseFog, clumps: 0, heightFalloffMetres: 1, groundNormalY: 1, groundOffsetMetres: -1e6,
    photoScaleU: crop.scaleU, photoScaleV: crop.scaleV, photoOffsetU: crop.offsetU, photoOffsetV: crop.offsetV,
    previousPhotoScaleU: previousCrop.scaleU, previousPhotoScaleV: previousCrop.scaleV,
    previousPhotoOffsetU: previousCrop.offsetU, previousPhotoOffsetV: previousCrop.offsetV,
  });
  bench.submit((pass) => field.carryFogOver(pass, previousField));
  const [fog, flow] = [await bench.readVectors(field.fog), await bench.readVectors(field.flow)];
  previousField.destroy();
  field.destroy();
  bench.close();
  return { fog, flow };
}
