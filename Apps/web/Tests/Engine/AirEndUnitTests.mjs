import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';

const GRID_SIZE = [20, 20, 16];
const WALL_METRES = 100;
const THING_METRES = 2;
const LARGEST_SHARE_OFF = 0.01;
const ROWS_AT_THE_BOTTOM_THAT_SEE_NO_GROUND_BELOW_THEM = 2;

let harness;

before(async () => {
  harness = await BrowserHarness.start();
});

after(async () => {
  await harness.stop();
});

test('airBehindAThing_fourCellsWide_goesOnToTheWallBehindIt', async () => {
  const metresByColumn = await metresToTheEndOfTheAirByColumn({ surfaceMetresByColumn: wallBehindAThing({ fromColumn: 8, columnCount: 4 }) });

  assertMetresAreAbout(metresByColumn, wallBehindAThing({ fromColumn: 8, columnCount: 0 }));
});

test('airInFrontOfAThing_fiveCellsWide_endsAtTheThing', async () => {
  const surfaceMetresByColumn = wallBehindAThing({ fromColumn: 8, columnCount: 5 });

  const metresByColumn = await metresToTheEndOfTheAirByColumn({ surfaceMetresByColumn });

  assertMetresAreAbout(metresByColumn, surfaceMetresByColumn);
});

test('airAboveSlopingGround_inEveryRow_endsAtTheGround', async () => {
  const surfaceMetresByRow = Array.from({ length: GRID_SIZE[1] }, (_, row) => 30 / (row + 1));

  const metres = await metresToTheEndOfTheAir({ gridSize: GRID_SIZE, surfaceMetresByRow });

  const metresByRow = surfaceMetresByRow.map((_, row) => metres[row * GRID_SIZE[0]]);
  const rowsThatSeeTheGroundBelowThem = GRID_SIZE[1] - ROWS_AT_THE_BOTTOM_THAT_SEE_NO_GROUND_BELOW_THEM;
  assertMetresAreAbout(metresByRow.slice(0, rowsThatSeeTheGroundBelowThem), surfaceMetresByRow.slice(0, rowsThatSeeTheGroundBelowThem));
});

async function metresToTheEndOfTheAirByColumn({ surfaceMetresByColumn }) {
  const metres = await metresToTheEndOfTheAir({ gridSize: GRID_SIZE, surfaceMetresByColumn });
  const middleRow = GRID_SIZE[1] / 2;
  return metres.slice(middleRow * GRID_SIZE[0], (middleRow + 1) * GRID_SIZE[0]);
}

async function metresToTheEndOfTheAir(arrangement) {
  const { page, pageErrors } = await harness.openModulePage();
  const metres = await page.evaluate(async (benchArguments) => {
    const { metresToTheEndOfTheAir: measuredMetres } = await import('/Apps/web/Tests/Engine/AirEndBench.js');
    return measuredMetres(benchArguments);
  }, arrangement);
  assert.deepEqual(pageErrors, []);
  await page.close();
  return metres;
}

function wallBehindAThing({ fromColumn, columnCount }) {
  return Array.from({ length: GRID_SIZE[0] }, (_, column) => (column >= fromColumn && column < fromColumn + columnCount ? THING_METRES : WALL_METRES));
}

function assertMetresAreAbout(metres, expectedMetres) {
  const shareOff = metres.map((value, i) => Math.abs(value / expectedMetres[i] - 1));
  assert.ok(Math.max(...shareOff) < LARGEST_SHARE_OFF, `expected ${expectedMetres.map((value) => value.toFixed(1))}, got ${metres.map((value) => value.toFixed(1))}`);
}
