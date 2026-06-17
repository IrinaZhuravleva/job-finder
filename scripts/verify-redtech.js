const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: false, args: ['--start-maximized'] });
  const ctx = await browser.newContext({ viewport: null });
  const page = await ctx.newPage();

  await page.goto('http://localhost:3333');
  await page.waitForTimeout(1000);

  await page.evaluate(() => {
    const testJob = {
      jobId: 'test-redtech-real',
      title: 'Software Engineer in Test',
      company: 'RedTech Recruitment',
      url: 'https://www.linkedin.com/jobs/view/4423664481/',
      location: 'Cambridge, England, United Kingdom (Hybrid)',
      salary: null, postedAt: '1 week ago',
      source: 'linkedin', query: 'Senior QA Automation'
    };
    const existing = JSON.parse(localStorage.getItem('lj_last_results') || '{"jobs":[],"queries":[]}');
    existing.jobs = existing.jobs.filter(j => j.jobId !== 'test-redtech-real');
    existing.jobs.unshift(testJob);
    localStorage.setItem('lj_last_results', JSON.stringify(existing));
  });

  await page.reload();
  await page.waitForTimeout(1500);

  const applyBtn = await page.$('#apply-btn-test-redtech-real');
  if (!applyBtn) { console.error('Button not found!'); await browser.close(); process.exit(1); }

  await applyBtn.click();
  console.log('Clicked Easy Apply on RedTech...');

  for (let i = 0; i < 50; i++) {
    await page.waitForTimeout(3000);
    const data = await page.evaluate(async () => {
      const r = await fetch('/api/apply-status/test-redtech-real');
      return r.json();
    });
    console.log(`[${(i+1)*3}s] state=${data.state} msg="${data.message}"`);
    if (data.state !== 'running' && data.state !== 'idle') {
      console.log('\nFINAL:', data.state, '-', data.message);
      await page.waitForTimeout(500);
      await page.screenshot({ path: '/tmp/rt-final2.png' });
      break;
    }
  }

  await browser.close();
})();
