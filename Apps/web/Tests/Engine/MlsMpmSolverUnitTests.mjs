import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';
import { simulatedFogInBrowser } from './simulatedFogInBrowser.mjs';
import { airEnergy, cellAt, cellsOfARow, mean } from './gridMeasurements.mjs';

const GRID_SIZE = [24, 24, 8];
const WIDE_GRID_SIZE = [48, 48, 8];
const STEPS_PER_SECOND = 60;
const GUST = { u: 0.5, v: 0.5, velocityU: 1, velocityV: 0, radius: 0.15, strength: 1, outwardStrength: 0 };
const TAP = { ...GUST, velocityU: 0, outwardStrength: 1 };
const VORTEX = { u: 0.5, v: 0.5, radius: 0.1, spin: 1, strength: 1, leanU: 0, leanV: 0, growth: 1 };
const ONE_SECOND_OF_CALM = { seconds: 1, stepsPerSecond: STEPS_PER_SECOND };

let harness;

before(async () => {
  harness = await BrowserHarness.start();
});

after(async () => {
  await harness.stop();
});

test('gas_thatNobodyBlowsAt_standsStill', async () => {
  const { velocities } = await simulatedGas({ script: [ONE_SECOND_OF_CALM] });

  assert.equal(Math.max(...velocities.map((velocity) => Math.hypot(...velocity))), 0);
});

test('gust_blownForTheFourthTimeOverTheSamePath_movesTheAirAsFastAsTheFirst', async () => {
  const gust = { seconds: 0.25, stepsPerSecond: STEPS_PER_SECOND, windSources: [GUST] };
  const first = await simulatedGas({ script: [gust] });
  const fourth = await simulatedGas({ script: [gust, ONE_SECOND_OF_CALM, gust, ONE_SECOND_OF_CALM, gust, ONE_SECOND_OF_CALM, gust] });

  const firstSpeed = meanSpeedOnThePath(first.velocities);
  const fourthSpeed = meanSpeedOnThePath(fourth.velocities);
  assert.ok(Math.abs(fourthSpeed / firstSpeed - 1) < 0.25, `mean speed on the path in cells per second: ${firstSpeed} in the first gust, ${fourthSpeed} in the fourth`);
});

test('tap_onEvenFogWithoutMixing_opensAHoleWithADenseRim', async () => {
  const { densities } = await simulatedGas({
    gridSize: WIDE_GRID_SIZE,
    settings: { wakeMixing: 0, diffusion: 0 },
    script: [{ seconds: 0.5, stepsPerSecond: STEPS_PER_SECOND, windSources: [TAP] }, { seconds: 0.5, stepsPerSecond: STEPS_PER_SECOND }],
  });

  const fogByDistance = [3, 12].map((distance) => mean(ringAroundTheMiddle(distance).map((cell) => densities[cell])));
  assert.ok(fogByDistance[0] < 0.4 && fogByDistance[1] > 1.1, `fog 3 and 12 cells away from the tap: ${fogByDistance}`);
});

test('fog_blownAtAWallForTwoSeconds_getsTwoAndAHalfTimesAsDenseAndNoDenser', async () => {
  const { densities } = await simulatedGas({
    wallFromColumn: 14,
    settings: { wakeMixing: 0, diffusion: 0 },
    script: [{ seconds: 2, stepsPerSecond: STEPS_PER_SECOND, windSources: [GUST] }],
  });

  const densestFog = Math.max(...densities);
  assert.ok(Math.abs(densestFog - 2.5) < 0.01, `densest fog, where even fog is 1: ${densestFog}`);
});

test('vortex_inTheGas_drawsTheAirInAndThinsTheFogInItsEye', async () => {
  const { velocities, densities } = await simulatedGas({
    gridSize: WIDE_GRID_SIZE, script: [{ seconds: 1.5, stepsPerSecond: 30, vortices: [VORTEX] }],
  });

  const inwardSpeed = mean(ringAroundTheMiddle(11).map((cell) => speedTowardTheMiddle(cell, velocities[cell])));
  const fogInTheEye = mean(ringAroundTheMiddle(1).map((cell) => densities[cell]));
  assert.ok(inwardSpeed > 0.3 && fogInTheEye < 0.6, `air toward the eye in cells per second: ${inwardSpeed}, fog in the eye: ${fogInTheEye}`);
});

test('vortexInTheGas_whenAFrameTakesNoTime_leavesNoBrokenVelocities', async () => {
  const { velocities } = await simulatedGas({
    script: [{ seconds: 0.5, stepsPerSecond: 30, vortices: [VORTEX] }, { stepCount: 1, stepsPerSecond: Infinity, vortices: [VORTEX] }],
  });

  assert.deepEqual(velocities.filter((velocity) => !velocity.every(Number.isFinite)), []);
});

test('gust_thatReachesTheEdgeOfTheScreen_fliesOn', async () => {
  const { velocities } = await simulatedGas({
    script: [{ seconds: 0.25, stepsPerSecond: STEPS_PER_SECOND, windSources: [{ ...GUST, u: 0.8 }] }, { seconds: 0.25, stepsPerSecond: STEPS_PER_SECOND }],
  });

  const speedAtTheEdge = mean(cellsOfARow(GRID_SIZE, { fromColumn: 18, columnCount: 6 }).map((cell) => velocities[cell][0]));
  assert.ok(speedAtTheEdge > 10, `mean speed toward the edge in cells per second: ${speedAtTheEdge}`);
});

test('gust_blownAtAWallAtAnAngle_fliesAlongTheWall', async () => {
  const { velocities } = await simulatedGas({
    wallFromColumn: 14, script: [{ seconds: 0.25, stepsPerSecond: STEPS_PER_SECOND, windSources: [{ ...GUST, velocityV: 1 }] }],
  });

  const [speedAtTheWall, speedFartherAway] = [13, 10].map((column) => mean(cellsOfARow(GRID_SIZE, { fromColumn: column, columnCount: 1 }).map((cell) => velocities[cell][1])));
  assert.ok(speedAtTheWall > 0.8 * speedFartherAway, `mean speed along the wall in cells per second: ${speedAtTheWall} at the wall, ${speedFartherAway} three cells away`);
});

test('gasAfterAGust_twoSecondsLater_hasLostAlmostAllItsEnergy', async () => {
  const gust = { seconds: 0.25, stepsPerSecond: STEPS_PER_SECOND, windSources: [GUST] };
  const inTheGust = await simulatedGas({ script: [gust] });
  const afterTheGust = await simulatedGas({ script: [gust, ONE_SECOND_OF_CALM, ONE_SECOND_OF_CALM] });

  const shareOfEnergyLeft = airEnergy(afterTheGust.velocities) / airEnergy(inTheGust.velocities);
  assert.ok(shareOfEnergyLeft < 0.1, `share of the energy left after two seconds: ${shareOfEnergyLeft}`);
});

test('gasAfterAGust_at30And120StepsPerSecond_keepsAlmostTheSameEnergy', async () => {
  const energyAt30Steps = await gasEnergyAfterAGust({ stepsPerSecond: 30 });
  const energyAt120Steps = await gasEnergyAfterAGust({ stepsPerSecond: 120 });

  assert.ok(Math.abs(energyAt30Steps / energyAt120Steps - 1) < 0.3, `energy of the gas: ${energyAt120Steps} at 120 steps per second, ${energyAt30Steps} at 30`);
});

function simulatedGas(simulation) {
  return simulatedFogInBrowser(harness, { solverId: 'mpm', gridSize: GRID_SIZE, ...simulation });
}

async function gasEnergyAfterAGust({ stepsPerSecond }) {
  const { velocities } = await simulatedGas({ script: [{ seconds: 0.1, stepsPerSecond, windSources: [GUST] }, { seconds: 0.3, stepsPerSecond }] });
  return airEnergy(velocities);
}

function meanSpeedOnThePath(velocities) {
  return mean(cellsOfARow(GRID_SIZE, { fromColumn: 8, columnCount: 8 }).map((cell) => velocities[cell][0]));
}

function ringAroundTheMiddle(distance) {
  const [width, height] = WIDE_GRID_SIZE;
  const cellsOfTheSlice = Array.from({ length: width * height }, (_, i) => cellAt(WIDE_GRID_SIZE, [i % width, Math.floor(i / width), 2]));
  return cellsOfTheSlice.filter((cell) => Math.round(Math.hypot(...fromTheMiddle(cell))) === distance);
}

function speedTowardTheMiddle(cell, [velocityX, velocityY]) {
  const [x, y] = fromTheMiddle(cell);
  return -(velocityX * x + velocityY * y) / Math.hypot(x, y);
}

function fromTheMiddle(cell) {
  const [width, height] = WIDE_GRID_SIZE;
  return [(cell % width) + 0.5 - width / 2, (Math.floor(cell / width) % height) + 0.5 - height / 2];
}
