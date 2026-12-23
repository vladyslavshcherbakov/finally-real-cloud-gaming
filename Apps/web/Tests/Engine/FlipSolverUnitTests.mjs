import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';
import { simulatedFogInBrowser } from './simulatedFogInBrowser.mjs';
import { airEnergy } from './gridMeasurements.mjs';

const NARROW_GUST = { u: 0.5, v: 0.5, velocityU: 1, velocityV: 0, radius: 0.05, strength: 1, outwardStrength: 0 };

let harness;

before(async () => {
  harness = await BrowserHarness.start();
});

after(async () => {
  await harness.stop();
});

test('airAfterAGust_at30And120StepsPerSecond_keepsAlmostTheSameEnergy', async () => {
  const energyAt120 = await airEnergyAfterAGust({ stepsPerSecond: 120 });
  const energyAt30 = await airEnergyAfterAGust({ stepsPerSecond: 30 });

  assert.ok(Math.abs(energyAt30 / energyAt120 - 1) < 0.3, `energy of the air: ${energyAt120} at 120 steps per second, ${energyAt30} at 30`);
});

async function airEnergyAfterAGust({ stepsPerSecond }) {
  const { velocities } = await simulatedFogInBrowser(harness, {
    solverId: 'flip', gridSize: [24, 24, 8],
    script: [{ seconds: 0.1, stepsPerSecond, windSources: [NARROW_GUST] }, { seconds: 0.3, stepsPerSecond }],
  });
  return airEnergy(velocities);
}
