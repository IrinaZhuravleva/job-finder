require('dotenv').config();
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const LI_STATE_FILE = path.join(__dirname, '../.li-state.json');
const LI_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

(async () => {
  const hasState = fs.existsSync(LI_STATE_FILE);
  console.log('Auth state file exists:', hasState);

  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-blink-features=AutomationControlled'],
    ignoreDefaultArgs: ['--enable-automation'],
  });

  const context = await browser.newContext({
    ...(hasState ? { storageState: LI_STATE_FILE } : {}),
    userAgent: LI_UA,
  });
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    window.chrome = { runtime: {} };
  });

  const page = await context.newPage();
  const url = 'https://www.linkedin.com/jobs/search/?keywords=QA%20Automation%20Engineer%20Playwright&location=United%20Kingdom&f_TPR=r2592000';

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  for (let i = 0; i < 4; i++) {
    await page.evaluate(y => window.scrollBy(0, y), 600 + Math.floor(Math.random() * 400));
    await page.waitForTimeout(800);
  }

  const finalUrl = page.url();
  console.log('Final URL:', finalUrl);
  console.log('Page title:', await page.title());

  // Attempt the same extraction as server.js
  const jobs = await page.evaluate(() => {
    const results = [];
    let cards = [...document.querySelectorAll(
      '[data-occludable-job-id], .jobs-search-results-list__list-item, .scaffold-layout__list-item'
    )];
    console.log('Primary selector count:', cards.length);
    if (cards.length === 0) {
      cards = [...document.querySelectorAll('.jobs-search__results-list > li, .base-card')];
      console.log('Fallback selector count:', cards.length);
    }
    const seen = new Set();
    for (const card of cards) {
      if (results.length >= 5) break;
      const linkEl = card.querySelector('a[href*="/jobs/view/"]');
      if (!linkEl) continue;
      const href = linkEl.href || linkEl.getAttribute('href') || '';
      const jobPath = href.match(/\/jobs\/view\/([^/?#]+)/)?.[1];
      if (!jobPath || seen.has(jobPath)) continue;
      seen.add(jobPath);
      const jobId = href.match(/\/jobs\/view\/(\d+)/)?.[1] || jobPath;
      const title = (
        card.querySelector('.artdeco-entity-lockup__title')?.textContent ||
        card.querySelector('.job-card-list__title')?.textContent ||
        card.querySelector('.base-search-card__title')?.textContent ||
        card.querySelector('h3')?.textContent || linkEl.textContent
      )?.trim();
      const company = (
        card.querySelector('.artdeco-entity-lockup__subtitle')?.textContent ||
        card.querySelector('.job-card-container__primary-description')?.textContent ||
        card.querySelector('.base-search-card__subtitle')?.textContent ||
        card.querySelector('.hidden-nested-link')?.textContent ||
        card.querySelector('h4')?.textContent
      )?.trim() || null;
      results.push({ title, company, jobId, href: href.split('?')[0] });
    }
    return results;
  });

  console.log(`\nExtracted ${jobs.length} jobs:`);
  jobs.forEach((j, i) => console.log(`  ${i+1}. ${j.title} @ ${j.company} [${j.jobId}]`));

  await browser.close();
})();
