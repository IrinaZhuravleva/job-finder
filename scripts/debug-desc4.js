const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ storageState: '.auth.json' });
  const page = await ctx.newPage();

  await page.goto('https://www.linkedin.com/jobs/view/4426228897/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.scrollBy(0, 600));
  await page.waitForTimeout(2000);

  const result = await page.evaluate(() => {
    const h2 = [...document.querySelectorAll('h2')].find(h => /about the job/i.test(h.textContent));
    if (!h2) return { error: 'no h2' };

    // Walk up and check next siblings at each level
    const levels = [];
    let el = h2;
    for (let i = 0; i < 8; i++) {
      el = el.parentElement;
      if (!el) break;
      const nextSib = el.nextElementSibling;
      levels.push({
        level: i,
        elTag: el.tagName,
        elCls: el.className.slice(0, 50),
        nextSibTag: nextSib?.tagName,
        nextSibCls: nextSib?.className?.slice(0, 50),
        nextSibLen: nextSib?.textContent?.trim().length,
        nextSibText: nextSib?.textContent?.trim().slice(0, 100),
        nextSibHTML: nextSib?.innerHTML?.slice(0, 200),
      });
      if (nextSib && nextSib.textContent.trim().length > 200) break;
    }
    return { levels };
  });

  console.log(JSON.stringify(result, null, 2));
  await browser.close();
})();
