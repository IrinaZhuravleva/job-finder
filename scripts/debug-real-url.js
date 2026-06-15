const { chromium } = require('playwright');
const fs = require('fs');

(async () => {
  // First: get a real job URL from the search API
  const http = require('http');
  const body = JSON.stringify({ resume: 'Senior QA Automation Engineer Playwright TypeScript', location: 'United Kingdom', maxResults: 3 });

  const jobUrl = await new Promise((resolve, reject) => {
    const req = http.request({ hostname: 'localhost', port: 3333, path: '/api/search', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } }, res => {
      let data = '';
      res.on('data', d => data += d);
      res.on('end', () => { const j = JSON.parse(data); resolve(j.jobs?.[0]?.url); });
    });
    req.on('error', reject);
    req.write(body); req.end();
  });

  console.log('Testing URL:', jobUrl);
  if (!jobUrl) { console.log('No jobs found'); return; }

  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ storageState: '.auth.json' });
  const page = await ctx.newPage();

  await page.goto(jobUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.scrollBy(0, 600));
  await page.waitForTimeout(2000);

  const result = await page.evaluate(() => {
    // Find "About the job" heading and its parent
    const headings = [...document.querySelectorAll('h2, h3')];
    const aboutJob = headings.find(h => /about the job/i.test(h.textContent));
    const containerEl = aboutJob?.closest('section') || aboutJob?.closest('.artdeco-card') || aboutJob?.parentElement?.parentElement;
    
    // Also try common selectors
    const selectors = [
      '.jobs-description',
      '.jobs-description__container',
      '[class*="jobs-description"]',
      '.artdeco-card:last-of-type',
      'section.artdeco-card',
      '[data-test-id="job-details"]',
    ];

    const found = {};
    for (const s of selectors) {
      const el = document.querySelector(s);
      found[s] = el ? el.className.slice(0, 60) + ' → ' + el.textContent.trim().slice(0, 80) : null;
    }

    return {
      aboutJobFound: !!aboutJob,
      containerClass: containerEl?.className?.slice(0, 100) || 'none',
      containerText: containerEl?.textContent?.trim().slice(0, 200) || '',
      containerHTML: containerEl?.innerHTML?.slice(0, 300) || '',
      found,
    };
  });

  console.log('About the job heading found:', result.aboutJobFound);
  console.log('Container class:', result.containerClass);
  console.log('Container text:', result.containerText);
  console.log('\nSelector results:');
  for (const [s, v] of Object.entries(result.found)) {
    if (v) console.log(`  ✓ ${s}: ${v}`);
    else console.log(`  ✗ ${s}`);
  }

  await page.screenshot({ path: '/tmp/real-jobpage.png' });
  await browser.close();
})();
