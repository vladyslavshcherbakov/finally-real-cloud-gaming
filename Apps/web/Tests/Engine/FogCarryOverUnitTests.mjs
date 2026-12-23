import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';

const PORTRAIT = { grid: [8, 16, 2], cropOfASquarePhoto: { scaleU: 0.5, scaleV: 1, offsetU: 0.25, offsetV: 0 } };
const LANDSCAPE = { grid: [16, 8, 2], cropOfASquarePhoto: { scaleU: 1, scaleV: 0.5, offsetU: 0, offsetV: 0.25 } };
const PORTRAIT_WITH_SMALLER_CELLS = { grid: [16, 32, 2], cropOfASquarePhoto: PORTRAIT.cropOfASquarePhoto };

let harness;

before(async () => {
  harness = await BrowserHarness.start();
});

after(async () => {
  await harness.stop();
});

test('clearedFog_whenThePhoneTurnsFromPortraitToLandscape_staysOnTheSamePartOfThePhoto', async () => {
  const { fog } = await fogCarriedOver({ from: PORTRAIT, to: LANDSCAPE, clearedCells: [[4, 8], [5, 8], [4, 9], [5, 9]] });

  const clearedCells = cellsWhere(fog, LANDSCAPE.grid, ([density]) => density < 0.01);
  assert.deepEqual(clearedCells, [[8, 4], [9, 4], [8, 5], [9, 5]]);
});

test('sidesOfThePhoto_thatComeIntoViewWhenThePhoneTurns_openBehindBaseFog', async () => {
  const { fog } = await fogCarriedOver({ from: PORTRAIT, to: LANDSCAPE, baseFog: 5 });

  const middleRow = Array.from({ length: 16 }, (_, x) => fog[4 * 16 + x][0]);
  assert.deepEqual(middleRow, [4.5, 3.5, 2.5, 1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1.5, 2.5, 3.5, 4.5]);
});

test('movedFogDetail_onAGridWithCellsOfHalfTheSize_isMovedByTwiceAsManyCellsAcrossTheScreen', async () => {
  const { fog, flow } = await fogCarriedOver({ from: PORTRAIT, to: PORTRAIT_WITH_SMALLER_CELLS, movedDetail: [1, -2, 3] });

  assert.deepEqual(fog[0].slice(1), [2, -4, 3]);
  assert.deepEqual(flow[0].slice(0, 3), [2, -4, 3]);
});

async function fogCarriedOver({ from, to, baseFog = 1, clearedCells = [], movedDetail = [0, 0, 0] }) {
  const { page, pageErrors } = await harness.openModulePage();
  const carriedOver = await page.evaluate(async (benchArguments) => {
    const { fogCarriedOver: carryOver } = await import('/Apps/web/Tests/Engine/FogCarryOverBench.js');
    return carryOver(benchArguments);
  }, {
    previousGrid: from.grid, previousCrop: from.cropOfASquarePhoto, grid: to.grid, crop: to.cropOfASquarePhoto, baseFog, clearedCells, movedDetail,
  });
  assert.deepEqual(pageErrors, []);
  await page.close();
  return carriedOver;
}

function cellsWhere(vectors, [width, height], isWanted) {
  return vectors.slice(0, width * height).flatMap((vector, cell) => (isWanted(vector) ? [[cell % width, Math.floor(cell / width)]] : []));
}
