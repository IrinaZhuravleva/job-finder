const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto('http://localhost:3333/');

  // Do a search first
  await page.fill('#resume', 'Senior QA Automation Engineer\nPlaywright TypeScript SDET BDD React\nLead QA 7 years');
  await page.click('#searchBtn');

  // Wait for job cards
  await page.waitForSelector('.job-card', { timeout: 60000 });
  await page.screenshot({ path: '/tmp/cards-with-buttons.png' });
  console.log('Cards loaded');

  const cardCount = await page.$$eval('.job-card', els => els.length);
  const descBtns  = await page.$$eval('.btn-desc', els => els.length);
  const applyBtns = await page.$$eval('.btn-easy-apply', els => els.length);
  console.log(`Cards: ${cardCount}, Description buttons: ${descBtns}, Easy Apply buttons: ${applyBtns}`);

  // Click "Description" on first card
  await page.click('.btn-desc');
  await page.waitForTimeout(500);
  const overlayVisible = await page.$eval('#descOverlay', el => el.classList.contains('show'));
  console.log('Description modal opened:', overlayVisible);
  await page.screenshot({ path: '/tmp/desc-modal-loading.png' });

  // Wait for description to load
  await page.waitForFunction(() => document.getElementById('descContent').style.display !== 'none', { timeout: 20000 }).catch(() => {});
  await page.screenshot({ path: '/tmp/desc-modal-loaded.png' });

  const descText = await page.$eval('#descContent', el => el.textContent.slice(0, 100)).catch(() => '');
  console.log('Description content snippet:', descText);

  await browser.close();
})();
