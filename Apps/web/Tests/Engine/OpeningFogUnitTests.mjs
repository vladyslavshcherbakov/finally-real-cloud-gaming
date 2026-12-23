import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { BrowserHarness } from '../BrowserHarness.mjs';

let harness;

before(async () => {
  harness = await BrowserHarness.start();
});

after(async () => {
  await harness.stop();
});

test('openingFogOfEveryCell_tenMinutesIntoTheGame_isTheSameAsAtTheStart', async () => {
  const [atTheStart, tenMinutesLater] = await openingFogOfTheCells({ gridSize: [8, 8, 8], atSeconds: [0, 600] });

  assert.deepEqual(tenMinutesLater, atTheStart);
});

async function openingFogOfTheCells(arrangement) {
  const { page, pageErrors } = await harness.openModulePage();
  const openingFogByMoment = await page.evaluate(async (benchArguments) => {
    const { openingFogOfTheCells: measuredOpeningFog } = await import('/Apps/web/Tests/Engine/OpeningFogBench.js');
    return measuredOpeningFog(benchArguments);
  }, arrangement);
  assert.deepEqual(pageErrors, []);
  await page.close();
  return openingFogByMoment;
}
