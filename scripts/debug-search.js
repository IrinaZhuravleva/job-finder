const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  const query = 'Lead QA Automation Engineer Playwright TypeScript';
  const location = 'United Kingdom';
  const url = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(query)}&location=${encodeURIComponent(location)}&f_TPR=r2592000`;

  console.log('Opening:', url);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  const finalUrl = page.url();
  console.log('Final URL:', finalUrl);

  // Take a screenshot
  await page.screenshot({ path: '/tmp/linkedin-search.png', fullPage: false });

  // Check what's on the page
  const title = await page.title();
  console.log('Page title:', title);

  // Count different card selectors
  const counts = await page.evaluate(() => ({
    occludable: document.querySelectorAll('[data-occludable-job-id]').length,
    scaffoldItem: document.querySelectorAll('.scaffold-layout__list-item').length,
    guestLi: document.querySelectorAll('.jobs-search__results-list > li').length,
    baseCard: document.querySelectorAll('.base-card').length,
    anyJobLink: document.querySelectorAll('a[href*="/jobs/view/"]').length,
    bodySnippet: document.body.innerText.slice(0, 500),
  }));

  console.log('Selector counts:', JSON.stringify({
    occludable: counts.occludable,
    scaffoldItem: counts.scaffoldItem,
    guestLi: counts.guestLi,
    baseCard: counts.baseCard,
    anyJobLink: counts.anyJobLink,
  }, null, 2));
  console.log('Body snippet:\n', counts.bodySnippet);

  await browser.close();
})();
