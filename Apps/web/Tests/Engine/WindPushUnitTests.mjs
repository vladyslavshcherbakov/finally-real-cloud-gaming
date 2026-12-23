import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';

const SCREENS = { Portrait: [16, 36, 4], Landscape: [36, 16, 4] };
const RADIUS = 0.15;
const WEAKEST_CHECKED_PUSH = 0.1;
const LARGEST_ANGLE_DEGREES = 1;

let harness;

before(async () => {
  harness = await BrowserHarness.start();
});

after(async () => {
  await harness.stop();
});

for (const [orientation, gridSize] of Object.entries(SCREENS)) {
  test(`tap_onA${orientation}Screen_pushesTheAirStraightAwayFromTheFinger`, async () => {
    const { page, pageErrors } = await harness.openModulePage();

    const pushes = await page.evaluate(async (benchArguments) => {
      const { pushesOfATap } = await import('/Apps/web/Tests/Engine/WindPushBench.js');
      return pushesOfATap(benchArguments);
    }, { gridSize, tapCell: [gridSize[0] / 2, gridSize[1] / 2], radius: RADIUS });

    const pushedCells = pushes.filter(({ push }) => Math.hypot(...push) > WEAKEST_CHECKED_PUSH);
    const largestAngle = Math.max(...pushedCells.map(({ cellsFromTheTap, push }) => angleDegrees(cellsFromTheTap, push)));
    assert.ok(largestAngle < LARGEST_ANGLE_DEGREES, `largest angle between the push and the way from the finger: ${largestAngle}° over ${pushedCells.length} cells`);
    assert.deepEqual(pageErrors, []);
    await page.close();
  });
}

function angleDegrees([fromX, fromY], [toX, toY]) {
  return Math.abs(Math.atan2(fromX * toY - fromY * toX, fromX * toX + fromY * toY)) * (180 / Math.PI);
}
