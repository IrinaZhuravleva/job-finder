const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const AUTH_FILE = '.auth.json';
  const hasAuth = fs.existsSync(AUTH_FILE);
  console.log('Auth file exists:', hasAuth);

  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext(hasAuth ? { storageState: AUTH_FILE } : {});
  const page = await ctx.newPage();

  // Use a known job URL from previous search
  const url = 'https://www.linkedin.com/jobs/view/senior-qa-automation-engineer-at-future-4263628460/';
  console.log('Fetching:', url);

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  const finalUrl = page.url();
  console.log('Final URL:', finalUrl);

  const result = await page.evaluate(() => {
    const selectors = [
      '.jobs-description-content__text',
      '.jobs-description__content',
      '.show-more-less-html__markup',
      '.description__text',
      '[class*="description__text"]',
      '.jobs-box__html-content',
      'article',
    ];

    const found = {};
    for (const s of selectors) {
      const el = document.querySelector(s);
      found[s] = el ? el.textContent.trim().slice(0, 80) : null;
    }

    // Also dump all classes that contain "description"
    const descEls = [...document.querySelectorAll('[class*="description"]')]
      .map(el => ({ cls: el.className.slice(0, 60), text: el.textContent.trim().slice(0, 50) }))
      .slice(0, 10);

    return { found, descEls, bodySnippet: document.body.innerText.slice(0, 300) };
  });

  console.log('\nSelector results:');
  for (const [sel, val] of Object.entries(result.found)) {
    console.log(`  ${sel}: ${val ? `"${val}"` : 'NOT FOUND'}`);
  }
  console.log('\nElements with "description" in class:');
  result.descEls.forEach(e => console.log(`  .${e.cls} → "${e.text}"`));
  console.log('\nBody snippet:\n', result.bodySnippet);

  await browser.close();
})();
