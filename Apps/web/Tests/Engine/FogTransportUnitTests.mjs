import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';

const GRID_SIZE = [8, 8, 4];
const SURFACE_IN_THE_THIRD_SLICE_BEHIND_ONE_SLICE_OF_AIR = { slicesOfAir: 1, slicesWithFog: 3 };

let harness;

before(async () => {
  harness = await BrowserHarness.start();
});

after(async () => {
  await harness.stop();
});

test('fogAtASurface_whenTheAirInFrontOfItFliesSideways_fliesAlongTheSurfaceWithIt', async () => {
  const densities = await fogAfterOneSecond({
    ...SURFACE_IN_THE_THIRD_SLICE_BEHIND_ONE_SLICE_OF_AIR, airVelocity: [2, 0, 0], fogCells: [[3, 4, 0], [3, 4, 1], [3, 4, 2]],
  });

  assert.deepEqual(cellsWithFog(densities).filter(([, , slice]) => slice < 3), [[5, 4, 0], [5, 4, 1], [5, 4, 2]]);
});

test('fogAtASurface_whenTheAirInFrontOfItFliesIntoTheScene_staysAtTheSurface', async () => {
  const densities = await fogAfterOneSecond({
    ...SURFACE_IN_THE_THIRD_SLICE_BEHIND_ONE_SLICE_OF_AIR, airVelocity: [0, 0, 1], fogCells: [[3, 4, 2]],
  });

  assert.deepEqual(cellsWithFog(densities).filter(([, , slice]) => slice < 3), [[3, 4, 2]]);
});

async function fogAfterOneSecond(arrangement) {
  const { page, pageErrors } = await harness.openModulePage();
  const densities = await page.evaluate(async (benchArguments) => {
    const { fogAfterOneSecond: transportFog } = await import('/Apps/web/Tests/Engine/FogTransportBench.js');
    return transportFog(benchArguments);
  }, { gridSize: GRID_SIZE, ...arrangement });
  assert.deepEqual(pageErrors, []);
  await page.close();
  return densities;
}

function cellsWithFog(densities) {
  const [width, height] = GRID_SIZE;
  return densities.flatMap((density, cell) => (density > 0.01 ? [[cell % width, Math.floor(cell / width) % height, Math.floor(cell / (width * height))]] : []));
}
