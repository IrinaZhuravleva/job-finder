const { chromium } = require('playwright');
const path = require('path');
const LI_PROFILE_DIR = path.join(__dirname, '..', '.li-profile');

(async () => {
  console.log('Profile dir exists:', require('fs').existsSync(LI_PROFILE_DIR));

  const ctx = await chromium.launchPersistentContext(LI_PROFILE_DIR, {
    headless: false,
    channel: 'chrome',
    args: ['--start-maximized', '--disable-blink-features=AutomationControlled'],
    ignoreDefaultArgs: ['--enable-automation'],
    viewport: null,
  });

  const page = await ctx.newPage();
  await page.goto('https://www.linkedin.com/jobs/view/4423664481/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);

  const finalUrl = page.url();
  console.log('URL:', finalUrl);

  const signInBtn = await page.$('a.nav__button-secondary').catch(() => null);
  console.log('Sign-in in header (= NOT logged in):', !!signInBtn);

  const applyBtns = await page.$$eval(
    'button:has-text("Easy Apply"), button:has-text("Apply")',
    els => els.map(el => el.textContent.trim().slice(0, 40))
  );
  console.log('Apply buttons:', applyBtns);

  await page.screenshot({ path: '/tmp/rt-persistent.png', fullPage: false });
  console.log('Screenshot: /tmp/rt-persistent.png');

  await ctx.close();
})();
