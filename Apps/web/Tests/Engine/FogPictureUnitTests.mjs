import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';

const GRID_SIZE = [24, 24, 16];
const PIXELS_PER_CELL = 8;
const CANVAS_SIZE = [GRID_SIZE[0] * PIXELS_PER_CELL, GRID_SIZE[1] * PIXELS_PER_CELL];

let harness;

before(async () => {
  harness = await BrowserHarness.start();
});

after(async () => {
  await harness.stop();
});

for (const surfaceMetres of [1.5, 2.5, 20, 900]) {
  test(`photoOfAThing_${surfaceMetres}MetresAwayInFogThatThickensTowardTheGround_opensBehindTheFogOfTheThicknessSetting`, async () => {
    const shareSeen = await shareOfAWhitePhotoSeen({ settings: { fogThickness: 1, heightFalloff: 10 }, cameraHeightMetres: 20, surfaceMetres });

    const [width, height] = CANVAS_SIZE;
    const shareSeenBelowTheMiddle = shareSeen[height * 0.75 * width + width / 2];
    assert.ok(Math.abs(shareSeenBelowTheMiddle - 0.35) < 0.02, `share of the photo seen: ${shareSeenBelowTheMiddle}`);
  });
}

async function shareOfAWhitePhotoSeen(arrangement) {
  const { page, pageErrors } = await harness.openModulePage();
  const shareSeen = await page.evaluate(async (benchArguments) => {
    const { shareOfAWhitePhotoSeen: measuredShare } = await import('/Apps/web/Tests/Engine/FogPictureBench.js');
    return measuredShare(benchArguments);
  }, { gridSize: GRID_SIZE, canvasSize: CANVAS_SIZE, ...arrangement });
  assert.deepEqual(pageErrors, []);
  await page.close();
  return shareSeen;
}
