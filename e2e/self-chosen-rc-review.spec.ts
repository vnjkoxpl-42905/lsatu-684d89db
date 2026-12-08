import { expect, test } from '@playwright/test';

test('a student can cancel the score reveal or skip review explicitly', async ({ page }) => {
  await page.goto('/?fixture=self-review');
  await page.getByRole('button', { name: 'Choice B', exact: true }).click();
  await page.getByRole('button', { name: 'Finish section', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm finish' }).click();
  await page.getByRole('button', { name: 'Skip to results' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Blind review', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Skip to results' }).click();
  await page.getByRole('button', { name: 'Open results' }).click();
  await expect(page.getByRole('heading', { name: 'RC section results' })).toBeVisible();
  await expect(page.getByText('Timed score', { exact: true })).toBeVisible();
  await expect(page.getByText('Blind review score', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: 'Reviewed' })).toHaveCount(0);
});

test('finish four RC passages and revise only the flagged answer', async ({ page }) => {
  await page.goto('/?fixture=self-review');
  await page.getByRole('button', { name: 'Flag question', exact: true }).click();
  for (let n = 1; n <= 27; n++) {
    await expect(page.getByText(`Synthetic question ${n}`, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: n === 1 ? 'Choice B' : 'Choice A', exact: true }).click();
    if (n < 27) await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Finish section', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('0 unanswered');
  await page.getByRole('button', { name: 'Confirm finish' }).click();
  await expect(page.getByRole('heading', { name: 'Section complete' })).toBeVisible();
  await expect(page.getByText('Timed score', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Blind review', exact: true }).click();
  await page.getByRole('navigation', { name: 'Review questions' }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Choice A', exact: true }).click();
  await page.getByRole('button', { name: 'Save and leave review' }).click();
  await page.getByRole('button', { name: /^(Resume )?blind review$/i }).click();
  await expect(page.getByRole('button', { name: 'Choice A is your answer and cannot be crossed out' })).toBeVisible();
  await page.getByRole('button', { name: 'Finish blind review', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'RC section results' })).toBeVisible();
  await expect(page.locator('dd')).toHaveText(['26 / 27', '27 / 27', '1']);
  const tables = page.getByRole('table');
  await expect(tables).toHaveCount(4);
  const sizes = [5, 8, 8, 6];
  let question = 0;
  for (const [index, size] of sizes.entries()) {
    const rows = tables.nth(index).locator('tbody tr');
    await expect(rows).toHaveCount(size);
    for (const row of await rows.all()) {
      question++;
      await expect(row.getByRole('rowheader')).toContainText(`Q${question}`);
      await expect(row.getByRole('cell')).toHaveText(question === 1 ? ['B', 'AChanged', 'A'] : ['A', 'A', 'A']);
    }
  }
});
