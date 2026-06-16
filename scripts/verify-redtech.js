const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: false, args: ['--start-maximized'] });
  const ctx = await browser.newContext({ viewport: null });
  const page = await ctx.newPage();

  await page.goto('http://localhost:3333');
  await page.waitForTimeout(1000);

  await page.evaluate(() => {
    const fakeJob = {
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
    existing.jobs.unshift(fakeJob);
    localStorage.setItem('lj_last_results', JSON.stringify(existing));
  });

  await page.reload();
  await page.waitForTimeout(1500);

  console.log('Clicking Easy Apply...');
  const applyBtn = await page.$('#apply-btn-test-redtech-real');
  if (!applyBtn) { console.error('Button not found!'); await browser.close(); process.exit(1); }
  await applyBtn.click();

  // Wait for final state
  await page.waitForFunction(() => {
    const icon = document.getElementById('applyIcon')?.textContent || '';
    return icon === '❌' || icon === '✅' || icon === '⚠️';
  }, { timeout: 60000 });

  await page.waitForTimeout(300);
  await page.screenshot({ path: '/tmp/rt-chrome-result.png' });

  const icon = await page.$eval('#applyIcon', el => el.textContent);
  const msg  = await page.$eval('#applyMsg',  el => el.textContent);
  console.log('Icon:', icon);
  console.log('Message:', msg);

  await browser.close();
})();
