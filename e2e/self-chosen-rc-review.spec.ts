import { expect, test, type Page } from '@playwright/test';

/** The results page: its header figures, its question list, and one question's row. */
const report = (page: Page) => {
  const list = page.getByRole('region', { name: 'Question review' });
  return {
    heading: page.getByRole('heading', { name: 'PT120.S1', level: 1 }),
    figures: page.locator('dl > div'),
    rows: list.getByRole('button', { name: /^Q\d+\b/ }),
    row: (n: number) => list.getByRole('button', { name: new RegExp(`^Q${n}\\b`) }),
    filter: (name: RegExp) => list.getByRole('group', { name: 'Filter questions' }).getByRole('button', { name }),
    shown: list.getByText(/^\d+ of 27 questions$/),
  };
};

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
  const results = report(page);
  await expect(results.heading).toBeVisible();
  await expect(page.getByText('First answers', { exact: true })).toBeVisible();
  await expect(results.figures).toHaveText(['Unanswered26']);
  await expect(page.getByText(/blind review|after review/i)).toHaveCount(0);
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
  await expect(page.getByText('First answers', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Blind review', exact: true }).click();
  await page.getByRole('group', { name: 'Questions', exact: true }).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Choice A', exact: true }).click();
  await page.getByRole('button', { name: 'Save and leave review' }).click();
  await page.getByRole('button', { name: /^(Resume )?blind review$/i }).click();
  await expect(page.getByRole('button', { name: 'Choice A is your answer and cannot be crossed out' })).toBeVisible();
  await page.getByRole('button', { name: 'Finish blind review', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Finish', exact: true }).click();
  const results = report(page);
  await expect(results.heading).toBeVisible();
  await expect(page.getByText('First answers', { exact: true }).locator('..')).toContainText(/26\s*of 27/);
  await expect(results.figures).toHaveText([/^Blind review27\s*of 27$/, 'Answers changed1']);
  const passages = page.getByRole('region', { name: /^Passage \d · / });
  await expect(passages).toHaveCount(4);
  let question = 0;
  for (const [index, size] of [5, 8, 8, 6].entries()) {
    const rows = passages.nth(index).getByRole('button', { name: /^Q\d+\b/ });
    await expect(rows).toHaveCount(size);
    await expect(passages.nth(index)).toContainText(`${index ? size : size - 1} of ${size} right · ${size} after review`);
    for (const row of await rows.all()) {
      question++;
      await expect(row).toHaveAccessibleName(new RegExp(`^Q${question}\\b.*Main Point.*Level 2`));
      await expect(row).toContainText(question === 1 ? /B, missed; correct answer A/ : /A, correct/);
    }
  }
  await expect(results.row(1)).toContainText('Review: A, right');
  await expect(results.row(2)).not.toContainText('Review:');
  // Filters narrow the list to the matching rows.
  for (const name of [/^Incorrect 1$/, /^Changed in review 1$/, /^Flagged 1$/]) {
    await results.filter(name).click();
    await expect(results.shown).toHaveText('1 of 27 questions');
    await expect(results.rows).toHaveCount(1);
    await expect(results.row(1)).toBeVisible();
  }
  await results.filter(/^All questions 27$/).click();
  await expect(results.rows).toHaveCount(27);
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
  const questions = page.getByRole('group', { name: 'Questions', exact: true });
  await questions.getByRole('button').nth(13).click();
  await expect(page.getByText('Synthetic question 14', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Flag question', exact: true }).click();
  await page.getByRole('button', { name: 'Cross out choice C', exact: true }).click();
  await page.getByRole('button', { name: 'Yellow highlighter' }).click();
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
  await expect(page.getByText('First answers', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Blind review', exact: true }).click();
  await expect(page.getByText('Synthetic question 1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Choice A', exact: true }).click();
  await page.getByRole('button', { name: 'Finish blind review', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Finish', exact: true }).click();
  const results = report(page);
  await expect(results.heading).toBeVisible();
  await expect(page.getByText('First answers', { exact: true }).locator('..')).toContainText(/1\s*of 27/);
  await expect(results.figures).toHaveText([/^Blind review2\s*of 27$/, 'Answers changed1', 'Unanswered25']);
  await results.filter(/^Incorrect 1$/).click();
  await expect(results.shown).toHaveText('1 of 27 questions');
  await results.filter(/^Unanswered 25$/).click();
  await expect(results.shown).toHaveText('25 of 27 questions');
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
  await page.getByRole('group', { name: 'Questions', exact: true }).getByRole('button').first().click();
  await expect(page.getByText('Synthetic question 1', { exact: true })).toBeVisible();
  await expect(page.locator('[data-rc-highlight]').first()).toHaveText(marked!);
});
