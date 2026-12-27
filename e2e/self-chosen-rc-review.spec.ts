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
  await expect(page.locator('dd')).toHaveText(['26 / 27', '27 / 27', '1', '0']);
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
      await expect(row.getByRole('rowheader')).toContainText('Main Point · Level 2');
      await expect(row.getByRole('cell')).toHaveText(question === 1
        ? ['B, missed', 'A, rightChanged', 'A', /^\d+:\d\d/]
        : ['A, right', 'A, right', 'A', /^\d+:\d\d/]);
    }
  }
  // Filters narrow the passage tables to the matching rows.
  await page.getByRole('button', { name: 'Missed under time' }).click();
  await expect(page.getByRole('status')).toHaveText('1 of 27 questions · missed under time');
  await expect(page.getByRole('table')).toHaveCount(1);
  await expect(page.getByRole('table').locator('tbody tr')).toHaveCount(1);
  await page.getByRole('button', { name: 'Changed in review' }).click();
  await expect(page.getByRole('table').getByRole('rowheader')).toContainText('Q1');
  await page.getByRole('button', { name: 'Flagged' }).click();
  await expect(page.getByRole('status')).toHaveText('1 of 27 questions · flagged');
  await page.getByRole('button', { name: /^Main Point/ }).click();
  await expect(page.getByRole('status')).toHaveText('27 of 27 questions · Main Point');
  await page.getByRole('button', { name: 'All questions' }).click();
  await expect(page.getByRole('table')).toHaveCount(4);
});

test('leaving blind review from passage 3 keeps its flag, cross-out, highlight and place', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?fixture=self-review');
  for (let n = 1; n <= 27; n++) {
    await expect(page.getByText(`Synthetic question ${n}`, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Choice A', exact: true }).click();
    if (n < 27) await page.getByRole('button', { name: 'Next', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Finish section', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm finish' }).click();
  await page.getByRole('button', { name: 'Blind review', exact: true }).click();
  const questions = page.getByRole('navigation', { name: 'Review questions' });
  await questions.getByRole('button').nth(13).click();
  await expect(page.getByText('Synthetic question 14', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Flag question', exact: true }).click();
  await page.getByRole('button', { name: 'Cross out choice C', exact: true }).click();
  await page.getByLabel('Marker').selectOption('yellow');
  const line = page.locator('p').filter({ hasText: 'A claim needs evidence' }).first();
  const box = (await line.boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 5);
  await page.mouse.up();
  await expect(page.locator('[data-rc-highlight]')).not.toHaveCount(0);
  await page.getByRole('button', { name: 'Save and leave review' }).click();
  await expect(page.getByRole('heading', { name: 'Section complete' })).toBeVisible();

  await page.getByRole('button', { name: 'Blind review', exact: true }).click();
  await expect(page.getByText('Synthetic question 14', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove flag', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Restore choice C', exact: true })).toBeVisible();
  await expect(page.locator('[data-rc-highlight]')).not.toHaveCount(0);
  // Another question in the same passage shows the passage highlight but not Q14's aids.
  await questions.getByRole('button').nth(14).click();
  await expect(page.getByText('Synthetic question 15', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Flag question', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cross out choice C', exact: true })).toBeVisible();
  await expect(page.locator('[data-rc-highlight]')).not.toHaveCount(0);
});

test('when time runs out the section closes itself, keeps blanks, and still offers blind review', async ({ page }) => {
  await page.goto('/?fixture=self-review&expire=6000');
  await page.getByRole('button', { name: 'Flag question', exact: true }).click();
  await page.getByRole('button', { name: 'Choice B', exact: true }).click();
  await page.getByRole('button', { name: 'Next', exact: true }).click();
  await page.getByRole('button', { name: 'Choice A', exact: true }).click();
  // No Finish click: the clock ends the section.
  await expect(page.getByRole('heading', { name: 'Section complete' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Timed score', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Blind review', exact: true }).click();
  await expect(page.getByText('Synthetic question 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Choice A', exact: true }).click();
  await page.getByRole('button', { name: 'Finish blind review', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'RC section results' })).toBeVisible();
  await expect(page.locator('dd')).toHaveText(['1 / 27', '2 / 27', '1', '25']);
  await page.getByRole('button', { name: 'Missed under time' }).click();
  await expect(page.getByRole('status')).toHaveText('26 of 27 questions · missed under time');
});

test('a highlight made under time is there when blind review opens', async ({ page }) => {
  await page.goto('/?fixture=self-review');
  await page.getByRole('button', { name: 'Yellow highlighter' }).click();
  const line = page.locator('p').filter({ hasText: 'A claim needs evidence' }).first();
  const box = (await line.boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + 200, box.y + 5);
  await page.mouse.up();
  await expect(page.locator('[data-rc-highlight]')).not.toHaveCount(0);
  const marked = await page.locator('[data-rc-highlight]').first().textContent();
  await page.getByRole('button', { name: 'Choice A', exact: true }).click();
  await page.getByRole('button', { name: 'Finish section', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm finish' }).click();
  await page.getByRole('button', { name: 'Blind review', exact: true }).click();
  await page.getByRole('navigation', { name: 'Review questions' }).getByRole('button').first().click();
  await expect(page.getByText('Synthetic question 1', { exact: true })).toBeVisible();
  await expect(page.locator('[data-rc-highlight]').first()).toHaveText(marked!);
});
