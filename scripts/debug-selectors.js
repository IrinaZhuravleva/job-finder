const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  const url = `https://www.linkedin.com/jobs/search/?keywords=QA%20Automation%20Engineer%20Playwright&location=United%20Kingdom&f_TPR=r2592000`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  const result = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.jobs-search__results-list > li, .base-card')];
    return cards.slice(0, 3).map(card => {
      const linkEl = card.querySelector('a[href*="/jobs/view/"]');
      const href = linkEl?.href || linkEl?.getAttribute('href') || '';
      const jobId = href.match(/\/jobs\/view\/(\d+)/)?.[1];

      // Try ALL text-containing elements to find title/company
      const allText = [...card.querySelectorAll('*')]
        .filter(el => el.children.length === 0 && el.textContent.trim())
        .map(el => ({ tag: el.tagName, cls: el.className, text: el.textContent.trim().slice(0, 80) }))
        .slice(0, 15);

      return { href: href.slice(0, 80), jobId, allText };
    });
  });

  console.log(JSON.stringify(result, null, 2));

  await browser.close();
})();
