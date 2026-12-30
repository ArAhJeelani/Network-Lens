export async function checkSessions(page) {
  page.setDefaultTimeout(10000);
  const button = (name) => page.getByRole('button', { name, exact: true });
  const click = (name) => button(name).click();
  const start = async (variant = false) => {
    await page.evaluate((v) => window.app(v), variant);
    await page.waitForSelector('tbody tr');
  };
  async function save(name) {
    await click('Save Session');
    await page.getByLabel('Session name').fill(name);
    if (name === 'Before') await page.getByLabel('Mark as baseline').check();
    await page.getByText('Preview saved URLs', { exact: false }).click();
    if ((await page.locator('dialog').innerText()).includes('private'))
      throw Error('Unsafe preview');
    await click('Save');
    await button(name).waitFor();
  }
  await start();
  await click('Analyze Session');
  await page.locator('summary').first().waitFor();
  await save('Before');
  await page.reload();
  await start(true);
  await click('Sessions');
  await click('Before');
  await button('Return to live (120)').waitFor();
  await click('Return to live (120)');
  if ((await page.locator('tbody tr').count()) !== 120) throw Error('Live recording lost');
  await save('After');
  await page.locator('tr').filter({ hasText: 'After' }).getByText('Use candidate').click();
  await click('Compare sessions');
  await page.locator('.endpoints tbody tr').first().waitFor();
  await click('Swap sessions');
  await click('Compare sessions');
  await page.locator('.endpoints tbody tr').first().waitFor();
  await click('Swap sessions');
  await click('Compare sessions');
  await click('Reanalyze both');
  await page.getByText(/Both recordings reanalyzed/).waitFor();
  await page
    .getByText('Regressions (1)', { exact: false })
    .or(page.locator('summary').filter({ hasText: /Regressions \([1-9]/ }))
    .first()
    .waitFor();
  for (const [width, height] of [
    [1280, 800],
    [420, 800],
    [1160, 460],
  ]) {
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: 'screenshots/compare-' + width + '.png' });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByText('Export report', { exact: true }).click();
  for (const [name, ext] of [
    ['JSON', 'json'],
    ['CSV', 'csv'],
    ['Markdown', 'md'],
  ]) {
    await click('Preview ' + name);
    const data = await page.locator('textarea[readonly]').inputValue();
    if (!data || /private|\?key=/.test(data)) throw Error('Unsafe export');
    const [file] = await Promise.all([page.waitForEvent('download'), click('Download ' + ext)]);
    if (await file.failure()) throw Error('Download failed');
  }
  await page.getByText('Export report', { exact: true }).click();
  await page.getByLabel('Find endpoint').fill('inventory');
  await page.locator('.endpoints td button').first().click();
  await click('Candidate requests');
  await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 12);
  await click('Sessions');
  page.once('dialog', (d) => d.accept());
  await button('Delete').first().click();
  await page.waitForFunction(() => document.querySelectorAll('.history tbody tr').length === 1);
  await page.reload();
  await page.evaluate(() => window.app(false, 10000));
  await save('Large');
  await click('Large');
  await page.waitForFunction(() => document.querySelector('section b')?.textContent === '10000');
  await click('Sessions');
  await page.getByText('Performance budgets ·', { exact: false }).click();
  await click('Use mobile example');
  await click('Save profile');
  await page.waitForFunction(
    () => document.querySelector('[aria-label="Edit profile"]')?.options.length === 2,
  );
  await page.getByLabel('Edit profile').selectOption({ label: 'Mobile example' });
  await page.getByLabel('Recording for budget').selectOption({ label: 'Large' });
  await click('Check recording');
  await page.locator('td[data-result="Fail"]').first().waitFor();
  console.log('IndexedDB reload, snapshots, comparison, swap, exports, selection, delete passed');
}
