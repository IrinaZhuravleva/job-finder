const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ storageState: '.auth.json' });
  const page = await ctx.newPage();

  await page.goto('https://www.linkedin.com/jobs/view/senior-qa-automation-engineer-at-future-4263628460/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(5000);
  await page.evaluate(() => window.scrollBy(0, 800));
  await page.waitForTimeout(3000);

  const result = await page.evaluate(() => {
    // Try to find job description container
    const candidates = [
      document.querySelector('.jobs-description'),
      document.querySelector('[data-job-id]'),
      document.querySelector('.job-view-layout'),
      document.querySelector('main'),
      ...document.querySelectorAll('section'),
    ].filter(Boolean);

    const allClasses = [...document.querySelectorAll('[class]')]
      .map(el => el.className)
      .join(' ')
      .split(' ')
      .filter(c => c.includes('desc') || c.includes('job-view') || c.includes('detail'))
      .filter((v, i, a) => a.indexOf(v) === i)
      .slice(0, 20);

    const mainText = document.querySelector('main')?.innerText?.slice(0, 500) || '';

    return { allClasses, mainText, candidateCount: candidates.length };
  });

  console.log('Classes with desc/detail:', result.allClasses);
  console.log('Main text:\n', result.mainText);

  // Save screenshot
  await page.screenshot({ path: '/tmp/jobpage.png', fullPage: false });
  console.log('Screenshot saved to /tmp/jobpage.png');

  await browser.close();
})();
