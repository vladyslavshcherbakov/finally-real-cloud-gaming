import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';
import { simulatedFogInBrowser } from './simulatedFogInBrowser.mjs';
import { cellsOfARow, mean } from './gridMeasurements.mjs';
import { SOLVER_IDS } from '../../Engine/Solvers.js';

const GUST_TO_THE_RIGHT = { u: 0.5, v: 0.5, velocityU: 1, velocityV: 0, radius: 0.15, strength: 1, outwardStrength: 0 };
const STEPS_PER_SECOND = 60;
const GRID_SIZE = [24, 24, 8];

let harness;

before(async () => {
  harness = await BrowserHarness.start();
});

after(async () => {
  await harness.stop();
});

for (const solverId of SOLVER_IDS) {
  test(`airOfAGust_whenTheFogIsResetWithTheSolver_${solverId}_standsStill`, async () => {
    const { velocities } = await simulatedFogInBrowser(harness, {
      solverId, gridSize: GRID_SIZE,
      script: [
        { seconds: 0.2, stepsPerSecond: STEPS_PER_SECOND, windSources: [GUST_TO_THE_RIGHT] },
        { resetsFog: true },
        { seconds: 1 / STEPS_PER_SECOND, stepsPerSecond: STEPS_PER_SECOND },
      ],
    });

    const fastestAir = Math.max(...velocities.map((velocity) => Math.hypot(...velocity)));
    assert.equal(fastestAir, 0);
  });
}

for (const solverId of SOLVER_IDS.filter((id) => id !== 'flip')) {
  test(`airInAGust_withTheSolver_${solverId}_fliesAtLeastHalfAndAtMostTwiceAsFastAsWithFlip`, async () => {
    const speed = await speedOnThePathOfAGust(solverId);
    const speedWithFlip = await speedOnThePathOfAGust('flip');

    assert.ok(speed > 0.5 * speedWithFlip && speed < 2 * speedWithFlip, `mean speed in cells per second: ${speed}, with FLIP: ${speedWithFlip}`);
  });
}

async function speedOnThePathOfAGust(solverId) {
  const { velocities } = await simulatedFogInBrowser(harness, {
    solverId, gridSize: GRID_SIZE, script: [{ seconds: 0.25, stepsPerSecond: STEPS_PER_SECOND, windSources: [GUST_TO_THE_RIGHT] }],
  });
  return mean(cellsOfARow(GRID_SIZE, { fromColumn: 8, columnCount: 8 }).map((cell) => velocities[cell][0]));
}
