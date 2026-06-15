const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ storageState: '.auth.json' });
  const page = await ctx.newPage();

  await page.goto('https://www.linkedin.com/jobs/view/senior-qa-automation-engineer-at-future-4263628460/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(3000);

  // Scroll down to trigger lazy load
  await page.evaluate(() => window.scrollBy(0, 600));
  await page.waitForTimeout(2000);

  // Try clicking "See more" if present
  const seeMore = await page.$('button.jobs-description__footer-button, button:has-text("Show more")').catch(() => null);
  if (seeMore) { await seeMore.click(); await page.waitForTimeout(1000); }

  const result = await page.evaluate(() => {
    // Dump ALL elements with meaningful text
    const allDivs = [...document.querySelectorAll('div, section, article')]
      .filter(el => el.children.length < 5 && el.textContent.trim().length > 100)
      .map(el => ({ cls: el.className.slice(0, 80), text: el.textContent.trim().slice(0, 100) }))
      .slice(0, 20);
    return { allDivs, bodyLen: document.body.innerText.length };
  });

  console.log('Body length:', result.bodyLen);
  console.log('Content elements:');
  result.allDivs.forEach(e => console.log(`  [${e.cls}]\n   "${e.text}"\n`));

  await browser.close();
})();
