import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';

const GRID_SIZE = [24, 24, 8];
const [WIDTH, HEIGHT, DEPTH] = GRID_SIZE;
const WALL_COLUMN = 14;
const STEPS_PER_SECOND = 60;
const GUST = { u: 0.5, v: 0.5, velocityU: 1, velocityV: 0, radius: 0.15, strength: 1, outwardStrength: 0 };

let harness;

before(async () => {
  harness = await BrowserHarness.start();
});

after(async () => {
  await harness.stop();
});

test('airOfAGust_whileItFlies_swirls', async () => {
  const velocities = await airAfterAGust({ hasFlowNoise: true });

  const speedsAlongThePath = cellPairsAcrossThePath().map(([above, below]) => Math.abs(velocities[above][0] + velocities[below][0]) / 2);
  const swirlSpeeds = cellPairsAcrossThePath().map(([above, below]) => Math.abs(velocities[above][1] + velocities[below][1]) / 2);
  assert.ok(mean(swirlSpeeds) > 0.05 * mean(speedsAlongThePath), `mean speed in cells per second: ${mean(speedsAlongThePath)} along the path, ${mean(swirlSpeeds)} in swirls`);
});

test('airBlownAtAWall_atAnAngle_fliesAlongTheWall', async () => {
  const velocities = await airAfterAGust({ wallFromColumn: WALL_COLUMN, gust: { ...GUST, velocityV: 1 } });

  const atTheWall = cellsInFrontOfTheWall().map((cell) => velocities[cell]);
  const fastestIntoTheWall = Math.max(...atTheWall.map(([x]) => x));
  const fastestAlongTheWall = Math.max(...atTheWall.map(([, y]) => y));
  assert.equal(fastestIntoTheWall, 0);
  assert.ok(fastestAlongTheWall > 5, `fastest air along the wall in cells per second: ${fastestAlongTheWall}`);
});

test('airBlownAwayFromAWall_atAnAngle_fliesAlongTheWallAsFastAsFartherAway', async () => {
  const velocities = await airAfterAGust({ wallFromColumn: WALL_COLUMN, gust: { ...GUST, velocityU: -1, velocityV: 1 } });

  const atTheWall = velocities[cellAt(WALL_COLUMN - 1, HEIGHT / 2, 2)][1];
  const threeCellsAway = velocities[cellAt(WALL_COLUMN - 4, HEIGHT / 2, 2)][1];
  assert.ok(atTheWall > 0.8 * threeCellsAway, `speed along the wall in cells per second: ${atTheWall} at the wall, ${threeCellsAway} three cells away`);
});

async function airAfterAGust({ gust = GUST, ...bench }) {
  const { page, pageErrors } = await harness.openModulePage();
  const { velocities } = await page.evaluate(async (benchArguments) => {
    const { simulatedFog } = await import('/Apps/web/Tests/Engine/SimulationBench.js');
    return simulatedFog(benchArguments);
  }, { solverId: 'curl', gridSize: GRID_SIZE, ...bench, script: [{ seconds: 0.25, stepsPerSecond: STEPS_PER_SECOND, windSources: [gust] }] });
  assert.deepEqual(pageErrors, []);
  await page.close();
  return velocities;
}

function cellPairsAcrossThePath() {
  const cellsAlongThePath = Array.from({ length: 8 * DEPTH }, (_, i) => [8 + (i % 8), Math.floor(i / 8)]);
  return cellsAlongThePath.map(([x, z]) => [cellAt(x, HEIGHT / 2 - 1, z), cellAt(x, HEIGHT / 2, z)]);
}

function cellsInFrontOfTheWall() {
  return Array.from({ length: HEIGHT }, (_, y) => cellAt(WALL_COLUMN - 1, y, 2));
}

function cellAt(x, y, z) {
  return x + WIDTH * (y + HEIGHT * z);
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
