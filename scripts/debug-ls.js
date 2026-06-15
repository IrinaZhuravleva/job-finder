const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto('http://localhost:3333/');

  // Type into textarea (triggers input event)
  await page.fill('#resume', 'Senior QA Automation Engineer\nPlaywright TypeScript SDET');
  await page.waitForTimeout(200);

  // Check what's in localStorage after typing
  const stored = await page.evaluate(() => localStorage.getItem('lj_resume'));
  console.log('Stored in localStorage after typing:', stored ? `"${stored.slice(0,50)}..."` : 'NULL');

  // Reload and check if value restored
  await page.reload();
  await page.waitForTimeout(500);
  const restoredValue = await page.$eval('#resume', el => el.value);
  console.log('Value after reload:', restoredValue ? `"${restoredValue.slice(0,50)}..."` : 'EMPTY');

  await browser.close();
})();
