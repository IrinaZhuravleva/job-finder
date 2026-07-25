// Test LinkedIn public (guest) search — no auth needed
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const { chromium } = require('playwright');

const LI_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

(async () => {
  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ['--disable-blink-features=AutomationControlled'],
      ignoreDefaultArgs: ['--enable-automation'],
    });
    const ctx = await browser.newContext({ userAgent: LI_UA });
    await ctx.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
      window.chrome = { runtime: {} };
    });

    const page = await ctx.newPage();

    // Test 1: guest jobs search page (server-rendered HTML)
    const url = 'https://www.linkedin.com/jobs/search/?keywords=QA+Automation+Engineer+Playwright&location=United+Kingdom&f_TPR=r2592000&f_LF=f_EA';
    console.log('Testing:', url);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(3000);

    const result = await page.evaluate(() => {
      // Public search uses different classes
      const s1 = document.querySelectorAll('.job-search-card').length;
      const s2 = document.querySelectorAll('[data-entity-urn]').length;
      const s3 = document.querySelectorAll('li[class*="result-card"]').length;
      const s4 = document.querySelectorAll('ul.jobs-search__results-list > li').length;
      const s5 = document.querySelectorAll('[class*="job-result"]').length;
      const s6 = document.querySelectorAll('a[href*="/jobs/view/"]').length;

      const jobLinks = [...document.querySelectorAll('a[href*="/jobs/view/"]')].slice(0, 5).map(a => ({
        text: a.textContent.trim().slice(0, 60),
        href: a.href.split('?')[0],
      }));

      const eaCount = [...document.querySelectorAll('a[href*="/jobs/view/"]')]
        .filter(a => {
          const card = a.closest('li') || a.closest('article') || a.parentElement;
          return card && /easy apply/i.test(card.textContent);
        }).length;

      const liClasses = [...document.querySelectorAll('ul li')].slice(0, 8).map(li => li.className.slice(0, 70));
      const bodySnippet = document.body.innerText.slice(0, 400);

      return { s1, s2, s3, s4, s5, s6, jobLinks, eaCount, liClasses, bodySnippet };
    });

    console.log('Final URL:', page.url());
    console.log('Total .job-search-card:', result.s1);
    console.log('Easy Apply links:', result.eaCount);

    // Now inspect card structure
    const cards = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('.job-search-card')];
      return cards.slice(0, 3).map(card => {
        const linkEl = card.querySelector('a[href*="/jobs/view/"]');
        const href = linkEl?.href || '';
        const jobId = href.match(/\/jobs\/view\/([^/?#]+)/)?.[1] || '';
        return {
          outerHTML: card.outerHTML.slice(0, 600),
          href,
          jobId,
          allText: card.innerText?.slice(0, 200),
          title: card.querySelector('.base-search-card__title, h3, [class*="title"]')?.textContent?.trim(),
          company: card.querySelector('.base-search-card__subtitle, h4, [class*="company"], [class*="employer"]')?.textContent?.trim(),
          location: card.querySelector('.job-search-card__location, [class*="location"]')?.textContent?.trim(),
          salary: card.querySelector('[class*="salary"]')?.textContent?.trim() || null,
        };
      });
    });
    console.log('\n--- Card structure ---');
    cards.forEach((c, i) => {
      console.log(`Card ${i}: jobId=${c.jobId}`);
      console.log(`  title: ${c.title}`);
      console.log(`  company: ${c.company}`);
      console.log(`  location: ${c.location}`);
      console.log(`  salary: ${c.salary}`);
      console.log(`  allText: ${c.allText?.slice(0, 100)}`);
      console.log(`  href: ${c.href}`);
    });

  } catch (err) {
    console.error('Error:', err.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
})();
