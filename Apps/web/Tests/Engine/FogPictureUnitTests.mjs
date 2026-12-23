import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';

const GRID_SIZE = [24, 24, 16];
const PIXELS_PER_CELL = 8;
const CANVAS_SIZE = [GRID_SIZE[0] * PIXELS_PER_CELL, GRID_SIZE[1] * PIXELS_PER_CELL];
const HALF_OF_THE_PHOTO = 0.5;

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

test('edgeOfThickFog_thatCrossesTheCellsAtAnAngle_looksStraight', async () => {
  const line = { rowAtTheLeftEdge: 6.13, rowsPerColumn: 0.5 };

  const shareSeen = await shareOfAWhitePhotoSeen({ settings: {}, surfaceMetres: 900, thickFogBelow: line });

  const columnsOfPixels = Array.from({ length: 16 * PIXELS_PER_CELL }, (_, i) => i + 4 * PIXELS_PER_CELL);
  const rowsFromTheLine = columnsOfPixels.map((x) => rowOfTheEdge(shareSeen, x) - (line.rowAtTheLeftEdge + (line.rowsPerColumn * (x + 0.5)) / PIXELS_PER_CELL));
  const largestStep = Math.max(...rowsFromTheLine) - Math.min(...rowsFromTheLine);
  assert.ok(largestStep < 0.25, `the edge steps by ${largestStep} of a cell, rows from the line: ${rowsFromTheLine.map((rows) => rows.toFixed(2))}`);
});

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

function rowOfTheEdge(shareSeen, x) {
  const [width, height] = CANVAS_SIZE;
  const shareAt = (y) => shareSeen[y * width + x];
  const firstPixelInTheFog = Array.from({ length: height }, (_, y) => y).find((y) => shareAt(y) < HALF_OF_THE_PHOTO);
  const lastPixelBeforeTheFog = firstPixelInTheFog - 1;
  const shareOfThePixelBeforeTheEdge = (shareAt(lastPixelBeforeTheFog) - HALF_OF_THE_PHOTO) / (shareAt(lastPixelBeforeTheFog) - shareAt(firstPixelInTheFog));
  return (lastPixelBeforeTheFog + 0.5 + shareOfThePixelBeforeTheEdge) / PIXELS_PER_CELL;
}
