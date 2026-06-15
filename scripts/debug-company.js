const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ storageState: '.auth.json' });
  const page = await ctx.newPage();

  const url = 'https://www.linkedin.com/jobs/search/?keywords=QA%20Automation%20Engineer%20Playwright&location=United%20Kingdom&f_TPR=r2592000';
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  const result = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.jobs-search__results-list > li, .base-card')];
    return cards.slice(0, 4).map(card => {
      const linkEl = card.querySelector('a[href*="/jobs/view/"]');
      const title = card.querySelector('h3, .base-search-card__title')?.textContent?.trim();

      // Check all candidate company selectors
      const selectors = {
        'primary-description': card.querySelector('.job-card-container__primary-description')?.textContent?.trim(),
        'base-search-card__subtitle': card.querySelector('.base-search-card__subtitle')?.textContent?.trim(),
        'hidden-nested-link': card.querySelector('.hidden-nested-link')?.textContent?.trim(),
        'h4': card.querySelector('h4')?.textContent?.trim(),
        'subtitle a': card.querySelector('.base-search-card__subtitle a')?.textContent?.trim(),
        'job-search-card__subtitle': card.querySelector('.job-search-card__subtitle')?.textContent?.trim(),
      };

      // Dump all leaf text nodes to find company text
      const leafTexts = [...card.querySelectorAll('*')]
        .filter(el => el.children.length === 0 && el.textContent.trim().length > 1 && el.textContent.trim().length < 60)
        .map(el => ({ tag: el.tagName, cls: el.className.slice(0,50), text: el.textContent.trim() }))
        .slice(0, 10);

      return { title, selectors, leafTexts };
    });
  });

  result.forEach((r, i) => {
    console.log(`\n=== Card ${i+1}: "${r.title}" ===`);
    console.log('Selectors:', JSON.stringify(r.selectors, null, 2));
    console.log('Leaf texts:', r.leafTexts.map(l => `[${l.cls.split(' ')[0]}] "${l.text}"`).join('\n  '));
  });

  await browser.close();
})();
