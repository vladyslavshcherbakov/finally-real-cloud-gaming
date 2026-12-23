import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';
import { SOLVER_IDS } from '../../Engine/Solvers.js';

const GUST_TO_THE_RIGHT = { u: 0.5, v: 0.5, velocityU: 1, velocityV: 0, radius: 0.15, strength: 1, outwardStrength: 0 };
const STEPS_PER_SECOND = 60;

let harness;

before(async () => {
  harness = await BrowserHarness.start();
});

after(async () => {
  await harness.stop();
});

for (const solverId of SOLVER_IDS) {
  test(`airOfAGust_whenTheFogIsResetWithTheSolver_${solverId}_standsStill`, async () => {
    const { page, pageErrors } = await harness.openModulePage();

    const { velocities } = await page.evaluate(async (benchArguments) => {
      const { simulatedFog } = await import('/Apps/web/Tests/Engine/SimulationBench.js');
      return simulatedFog(benchArguments);
    }, {
      solverId, gridSize: [24, 24, 8],
      script: [
        { seconds: 0.2, stepsPerSecond: STEPS_PER_SECOND, windSources: [GUST_TO_THE_RIGHT] },
        { resetsFog: true },
        { seconds: 1 / STEPS_PER_SECOND, stepsPerSecond: STEPS_PER_SECOND },
      ],
    });

    const fastestAir = Math.max(...velocities.map((velocity) => Math.hypot(...velocity)));
    assert.equal(fastestAir, 0);
    assert.deepEqual(pageErrors, []);
    await page.close();
  });
}
