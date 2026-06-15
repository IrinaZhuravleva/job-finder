const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ storageState: '.auth.json' });
  const page = await ctx.newPage();
  await page.goto('https://www.linkedin.com/jobs/view/4426228897/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  const r = await page.evaluate(() => ({
    h1: document.querySelector('h1')?.textContent?.trim(),
    title: document.title,
    // find elements with "Senior" text
    els: [...document.querySelectorAll('h1,h2,[data-testid]')]
      .map(el => ({ tag: el.tagName, testid: el.getAttribute('data-testid'), text: el.textContent.trim().slice(0,80) }))
      .slice(0, 10),
  }));
  console.log(JSON.stringify(r, null, 2));
  await browser.close();
})();
