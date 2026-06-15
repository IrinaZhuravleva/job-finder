const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

  await page.goto('http://localhost:3333/');
  await page.screenshot({ path: '/tmp/step1-initial.png' });
  console.log('Step 1: initial page loaded');

  // Paste resume text
  const resumeText = `Senior QA Automation Engineer
SDET with 7+ years experience
Skills: Playwright, TypeScript, Cypress, BDD, Cucumber, React
Lead QA at current company`;

  await page.fill('#resume', resumeText);
  await page.fill('#location', 'United Kingdom');
  await page.screenshot({ path: '/tmp/step2-filled.png' });
  console.log('Step 2: resume filled');

  // Click Find Jobs
  await page.click('#searchBtn');
  console.log('Step 3: search started, waiting...');

  // Wait for results or error (up to 30s)
  await page.waitForFunction(() => {
    const state = document.getElementById('stateBox');
    const jobs = document.getElementById('jobsList');
    if (jobs && jobs.children.length > 0) return true;
    if (state && state.style.display !== 'none' && state.textContent.includes('No jobs')) return true;
    if (state && state.style.display !== 'none' && state.textContent.includes('failed')) return true;
    return false;
  }, { timeout: 60000 }).catch(() => console.log('timeout waiting for results'));

  await page.screenshot({ path: '/tmp/step3-results.png' });
  
  const stateText = await page.$eval('#stateBox', el => el.textContent.trim()).catch(() => '');
  const errText = await page.$eval('#errBox', el => el.textContent.trim()).catch(() => '');
  const jobCount = await page.$$eval('.job-card', els => els.length).catch(() => 0);
  const queryTags = await page.$eval('#queryTags', el => el.textContent.trim()).catch(() => '');

  console.log('State box:', stateText);
  console.log('Error box:', errText);
  console.log('Job cards found:', jobCount);
  console.log('Query tags:', queryTags);

  await browser.close();
})();
