const express = require('express');
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');

const app = express();
const PORT = 3333;
const AUTH_FILE = path.join(__dirname, '.auth.json');
const LI_PROFILE_DIR = path.join(__dirname, '.li-profile');
const GD_PROFILE_DIR = path.join(__dirname, '.gd-profile');
const DATA_FILE = path.join(__dirname, '.job-data.json');
const GLASSDOOR_AUTH_FILE = path.join(__dirname, '.glassdoor-auth.json');

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function loadData() {
  try { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
  catch { return { applied: [], dismissed: [] }; }
}
function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

let setupStatus = { inProgress: false, message: '' };
let gdSetupStatus = { inProgress: false, message: '' };

function killProfileChrome() {
  try { execSync(`pkill -f "${LI_PROFILE_DIR}"`, { stdio: 'ignore' }); } catch (_) {}
}
function killGlassdoorChrome() {
  try { execSync(`pkill -f "${GD_PROFILE_DIR}"`, { stdio: 'ignore' }); } catch (_) {}
}
async function waitMs(ms) { return new Promise(r => setTimeout(r, ms)); }

// ─── Resume → search queries ───────────────────────────────────────────────

function extractSearchQueries(resumeText) {
  const t = resumeText;

  const hasPlaywright  = /playwright/i.test(t);
  const hasTypeScript  = /typescript/i.test(t);
  const hasCypress     = /cypress/i.test(t);
  const hasSelenium    = /selenium/i.test(t);
  const hasBDD         = /\bbdd\b|cucumber/i.test(t);
  const hasReact       = /\breact\b/i.test(t);
  const isSdet         = /\bsdet\b/i.test(t);
  const isLead         = /team lead|lead qa|qa lead|head of qa/i.test(t);
  const isSenior       = /\bsenior\b/i.test(t);

  const level = isLead ? 'Lead' : isSenior ? 'Senior' : '';

  const primarySkills = [
    hasPlaywright  && 'Playwright',
    hasTypeScript  && 'TypeScript',
    hasCypress     && 'Cypress',
    hasSelenium    && 'Selenium',
    hasBDD         && 'BDD',
  ].filter(Boolean);

  const queries = [];

  // Primary QA automation query
  const skillStr = primarySkills.slice(0, 2).join(' ');
  queries.push(`${level} QA Automation Engineer ${skillStr}`.trim().replace(/\s+/g, ' '));

  // SDET query
  if (isSdet) {
    queries.push(`SDET ${primarySkills[0] || 'TypeScript'}`.trim());
  }

  // React/Test Engineer query
  if (hasReact && hasTypeScript) {
    queries.push(`${level} Test Automation Engineer React TypeScript`.trim());
  }

  return [...new Set(queries)];
}

// ─── Routes ────────────────────────────────────────────────────────────────

app.get('/api/status', (req, res) => {
  res.json({
    authenticated: fs.existsSync(AUTH_FILE),
    setupInProgress: setupStatus.inProgress,
    setupMessage: setupStatus.message,
    glassdoorAuthenticated: fs.existsSync(GLASSDOOR_AUTH_FILE),
    glassdoorSetupInProgress: gdSetupStatus.inProgress,
  });
});

app.post('/api/setup', (req, res) => {
  if (setupStatus.inProgress) {
    return res.json({ message: 'Setup already in progress — complete the login in the browser window.' });
  }

  setupStatus = { inProgress: true, message: 'Browser opened. Please log in to LinkedIn.' };
  res.json({ message: 'Browser opened. Please log in to LinkedIn.' });

  // Run setup in background — don't await
  (async () => {
    let ctx;
    try {
      // Kill any Chrome that still holds the profile lock from a previous session
      killProfileChrome();
      await waitMs(600);
      // Persistent profile so LinkedIn treats us as a returning browser, not a new device
      ctx = await chromium.launchPersistentContext(LI_PROFILE_DIR, {
        headless: false,
        channel: 'chrome',
        args: ['--start-maximized', '--disable-blink-features=AutomationControlled'],
        ignoreDefaultArgs: ['--enable-automation'],
        viewport: null,
      });
      const page = await ctx.newPage();

      await page.goto('https://www.linkedin.com/login');

      await page.waitForURL(url => {
        const s = url.toString();
        return s.includes('/feed') || s.includes('/mynetwork') || s.includes('/jobs/');
      }, { timeout: 300_000 });

      // Touch AUTH_FILE as a "logged in" marker
      fs.writeFileSync(AUTH_FILE, JSON.stringify({ savedAt: new Date().toISOString() }));
      setupStatus = { inProgress: false, message: 'Connected!' };
      console.log('✓ LinkedIn profile saved to .li-profile/');
    } catch (err) {
      setupStatus = { inProgress: false, message: `Setup failed: ${err.message}` };
      console.error('Setup error:', err.message);
    } finally {
      if (ctx) await ctx.close().catch(() => {});
    }
  })();
});

app.post('/api/disconnect', (req, res) => {
  if (fs.existsSync(AUTH_FILE)) fs.unlinkSync(AUTH_FILE);
  if (fs.existsSync(LI_PROFILE_DIR)) fs.rmSync(LI_PROFILE_DIR, { recursive: true, force: true });
  res.json({ success: true });
});

app.post('/api/glassdoor-setup', (req, res) => {
  if (gdSetupStatus.inProgress) {
    return res.json({ message: 'Setup already in progress — complete the login in the browser window.' });
  }
  gdSetupStatus = { inProgress: true, message: 'Browser opened. Please log in to Glassdoor.' };
  res.json({ message: 'Browser opened. Please log in to Glassdoor.' });

  (async () => {
    let ctx;
    try {
      killGlassdoorChrome();
      await waitMs(600);
      ctx = await chromium.launchPersistentContext(GD_PROFILE_DIR, {
        headless: false,
        channel: 'chrome',
        args: ['--start-maximized', '--disable-blink-features=AutomationControlled'],
        ignoreDefaultArgs: ['--enable-automation'],
        viewport: null,
      });
      const page = await ctx.newPage();
      await page.goto('https://www.glassdoor.co.uk/profile/login_input.htm');
      // Wait until we land on a real Glassdoor page (jobs, profile, etc.) — not login, captcha, or challenge pages
      await page.waitForURL(url => {
        const s = url.toString();
        return s.includes('glassdoor') &&
          !s.includes('login') && !s.includes('signin') && !s.includes('register') &&
          !s.includes('captcha') && !s.includes('challenge') && !s.includes('checkpoint') &&
          (s.includes('/Jobs/') || s.includes('/jobs/') || s.includes('/member/') ||
           s.includes('/profile/') || s.includes('/index.htm') || s.includes('glassdoor.co.uk/'));
      }, { timeout: 300_000 });
      // Save storageState for headless search sessions
      await ctx.storageState({ path: GLASSDOOR_AUTH_FILE });
      gdSetupStatus = { inProgress: false, message: 'Connected!' };
      console.log('✓ Glassdoor profile saved');
    } catch (err) {
      gdSetupStatus = { inProgress: false, message: `Setup failed: ${err.message}` };
      console.error('Glassdoor setup error:', err.message);
    } finally {
      if (ctx) await ctx.close().catch(() => {});
    }
  })();
});

app.post('/api/glassdoor-disconnect', (req, res) => {
  killGlassdoorChrome();
  if (fs.existsSync(GLASSDOOR_AUTH_FILE)) fs.unlinkSync(GLASSDOOR_AUTH_FILE);
  if (fs.existsSync(GD_PROFILE_DIR)) fs.rmSync(GD_PROFILE_DIR, { recursive: true, force: true });
  res.json({ success: true });
});

app.post('/api/search', async (req, res) => {
  const { resume, location = 'United Kingdom', maxResults = 100, extraQueries = [] } = req.body;
  if (!resume?.trim()) return res.status(400).json({ error: 'Please provide your resume text.' });

  const autoQueries = extractSearchQueries(resume);
  const queries = [...new Set([...autoQueries, ...extraQueries.map(q => q.trim()).filter(Boolean)])];
  const { applied, dismissed } = loadData();
  const hiddenIds = new Set([
    ...dismissed.map(d => typeof d === 'string' ? d : d.jobId),
    ...applied.map(j => j.jobId),
  ]);
  const hiddenCompanies = new Set([
    ...applied.map(j => j.company?.toLowerCase()).filter(Boolean),
    ...dismissed.filter(d => typeof d !== 'string' && d.company).map(d => d.company.toLowerCase()),
  ]);

  const perSource = Math.ceil(maxResults / 2);
  const [liJobs, gdJobs] = await Promise.all([
    searchLinkedIn(queries, location, perSource, hiddenIds, hiddenCompanies),
    searchGlassdoor(queries, location, perSource, hiddenIds, hiddenCompanies),
  ]);

  // Interleave results: LI, GD, LI, GD, …
  const allJobs = [];
  const maxLen = Math.max(liJobs.length, gdJobs.length);
  for (let i = 0; i < maxLen && allJobs.length < maxResults; i++) {
    if (i < liJobs.length) allJobs.push(liJobs[i]);
    if (i < gdJobs.length && allJobs.length < maxResults) allJobs.push(gdJobs[i]);
  }

  res.json({
    jobs: allJobs,
    queries,
    authenticated: fs.existsSync(AUTH_FILE),
    glassdoorAuthenticated: fs.existsSync(GLASSDOOR_AUTH_FILE),
    total: allJobs.length,
  });
});

async function searchLinkedIn(queries, location, maxResults, hiddenIds, hiddenCompanies = new Set()) {
  const allJobs = [];
  const seenIds = new Set();
  const hasAuth = fs.existsSync(AUTH_FILE);
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const context = await browser.newContext(hasAuth ? { storageState: AUTH_FILE } : {});

    for (const query of queries) {
      if (allJobs.length >= maxResults) break;
      const page = await context.newPage();
      const url = `https://www.linkedin.com/jobs/search/?keywords=${encodeURIComponent(query)}`
                + `&location=${encodeURIComponent(location)}&f_TPR=r2592000`;
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(2000);
        for (let i = 0; i < 5; i++) {
          await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
          await page.waitForTimeout(1200);
        }
        const current = page.url();
        if (current.includes('/login') || current.includes('/authwall')) {
          if (hasAuth) fs.unlinkSync(AUTH_FILE);
          await page.close();
          break;
        }
        const jobs = await page.evaluate(() => {
          const results = [];
          let cards = [...document.querySelectorAll(
            '[data-occludable-job-id], .jobs-search-results-list__list-item, .scaffold-layout__list-item'
          )];
          if (cards.length === 0) {
            cards = [...document.querySelectorAll('.jobs-search__results-list > li, .base-card')];
          }
          const seen = new Set();
          for (const card of cards) {
            if (results.length >= 20) break;
            const linkEl = card.querySelector('a[href*="/jobs/view/"]');
            if (!linkEl) continue;
            const href = linkEl.href || linkEl.getAttribute('href') || '';
            const jobPath = href.match(/\/jobs\/view\/([^/?#]+)/)?.[1];
            if (!jobPath || seen.has(jobPath)) continue;
            seen.add(jobPath);
            const jobId = href.match(/\/jobs\/view\/(\d+)/)?.[1] || jobPath;
            const title = (
              card.querySelector('.artdeco-entity-lockup__title')?.textContent ||
              card.querySelector('.job-card-list__title')?.textContent ||
              card.querySelector('.base-search-card__title')?.textContent ||
              card.querySelector('h3')?.textContent || linkEl.textContent
            )?.trim();
            if (!title) continue;
            const company = (
              card.querySelector('.artdeco-entity-lockup__subtitle')?.textContent ||
              card.querySelector('.job-card-container__primary-description')?.textContent ||
              card.querySelector('.base-search-card__subtitle')?.textContent ||
              card.querySelector('.hidden-nested-link')?.textContent ||
              card.querySelector('h4')?.textContent
            )?.trim() || null;
            const location = (
              card.querySelector('.artdeco-entity-lockup__caption')?.textContent ||
              card.querySelector('.job-card-container__metadata-item')?.textContent ||
              card.querySelector('.job-search-card__location')?.textContent
            )?.trim() || null;
            const salary = (
              card.querySelector('.job-card-container__salary-info')?.textContent ||
              card.querySelector('.job-search-card__salary-info')?.textContent
            )?.trim() || null;
            const timeEl = card.querySelector('time');
            const postedAt = timeEl?.textContent?.trim() || timeEl?.getAttribute('datetime') || null;
            const cleanUrl = href.split('?')[0].replace(/^https?:\/\/[^/]+/, 'https://www.linkedin.com');
            results.push({ title, company, location, salary, postedAt, jobId, url: cleanUrl });
          }
          return results;
        });
        for (const job of jobs) {
          const co = job.company?.toLowerCase();
          if (/\bjunior\b|\bofficer\b/i.test(job.title)) continue;
          if (!seenIds.has(job.jobId) && !hiddenIds.has(job.jobId) && !hiddenCompanies.has(co) && allJobs.length < maxResults) {
            seenIds.add(job.jobId);
            allJobs.push({ ...job, source: 'linkedin', query });
          }
        }
      } catch (err) {
        console.error(`LinkedIn query "${query}" failed:`, err.message);
      }
      await page.close();
    }
    await browser.close();
  } catch (err) {
    if (browser) await ctx.close().catch(() => {});
    console.error('LinkedIn search error:', err.message);
  }
  return allJobs;
}

async function searchGlassdoor(queries, location, maxResults, hiddenIds, hiddenCompanies = new Set()) {
  const allJobs = [];
  const seenIds = new Set();
  const hasAuth = fs.existsSync(GLASSDOOR_AUTH_FILE);
  const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ['--disable-blink-features=AutomationControlled'],
      ignoreDefaultArgs: ['--enable-automation'],
    });
    const context = await browser.newContext({
      ...(hasAuth ? { storageState: GLASSDOOR_AUTH_FILE } : {}),
      userAgent: UA,
    });
    await context.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    });

    for (const query of queries) {
      if (allJobs.length >= maxResults) break;
      const page = await context.newPage();
      const url = `https://www.glassdoor.co.uk/Job/jobs.htm?sc.keyword=${encodeURIComponent(query)}`
                + `&locKeyword=${encodeURIComponent(location)}&fromAge=30`;
      try {
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForTimeout(3000);
        // Dismiss sign-up modal if present
        for (const sel of ['[alt="Close"]', '[data-test="modal-close-btn"]', 'button[class*="CloseButton"]', '.modal_closeIcon']) {
          const btn = await page.$(sel).catch(() => null);
          if (btn) { await btn.click().catch(() => {}); break; }
        }
        await page.waitForTimeout(500);

        const jobs = await page.evaluate(() => {
          const results = [];
          const seen = new Set();
          let cards = [...document.querySelectorAll('li[data-test="jobListing"]')];
          if (!cards.length) cards = [...document.querySelectorAll('[data-jobid]')];
          if (!cards.length) cards = [...document.querySelectorAll('li[class*="JobsList"]')];

          for (const card of cards) {
            if (results.length >= 20) break;
            const linkEl = card.querySelector('a[data-test="job-title"], a[href*="job-listing"]') ||
                           card.querySelector('a[href*="glassdoor"]');
            if (!linkEl) continue;
            const href = linkEl.href || '';
            const jlId = href.match(/[?&]jl=(\d+)/)?.[1];
            const jobId = 'gd_' + (jlId || href.split('/').pop().replace(/[^a-z0-9]/gi, '').slice(0, 20) || Math.random().toString(36).slice(2, 8));
            if (seen.has(jobId)) continue;
            seen.add(jobId);
            const title = (
              card.querySelector('[data-test="job-title"]')?.textContent ||
              card.querySelector('a[class*="jobTitle"]')?.textContent ||
              linkEl.textContent
            )?.trim();
            if (!title || title.length < 2) continue;
            const company = (
              card.querySelector('[data-test="employer-name"]')?.textContent ||
              card.querySelector('[class*="EmployerProfile"] span')?.textContent ||
              card.querySelector('[class*="employer-name"]')?.textContent
            )?.trim() || null;
            const location = (
              card.querySelector('[data-test="emp-location"]')?.textContent ||
              card.querySelector('[data-test="location"]')?.textContent ||
              card.querySelector('[class*="Location"]')?.textContent
            )?.trim() || null;
            const salary = (
              card.querySelector('[data-test="detailSalary"]')?.textContent ||
              card.querySelector('[class*="salaryEstimate"]')?.textContent
            )?.trim() || null;
            results.push({ title, company, location, salary, postedAt: null, jobId, url: href });
          }
          return results;
        });

        for (const job of jobs) {
          const co = job.company?.toLowerCase();
          if (/\bjunior\b|\bofficer\b/i.test(job.title)) continue;
          if (!seenIds.has(job.jobId) && !hiddenIds.has(job.jobId) && !hiddenCompanies.has(co) && allJobs.length < maxResults) {
            seenIds.add(job.jobId);
            allJobs.push({ ...job, source: 'glassdoor', query });
          }
        }
      } catch (err) {
        console.error(`Glassdoor query "${query}" failed:`, err.message);
      }
      await page.close();
    }
    await browser.close();
  } catch (err) {
    if (browser) await ctx.close().catch(() => {});
    console.error('Glassdoor search error:', err.message);
  }
  return allJobs;
}

// ─── Applied / Dismissed ───────────────────────────────────────────────────

app.get('/api/applied', (req, res) => {
  res.json(loadData().applied);
});

app.get('/api/hidden-ids', (_req, res) => {
  const data = loadData();
  const ids = [
    ...data.applied.map(j => j.jobId),
    ...data.dismissed.map(d => typeof d === 'string' ? d : d.jobId),
  ];
  const companies = [
    ...data.applied.map(j => j.company?.toLowerCase()).filter(Boolean),
    ...data.dismissed.filter(d => typeof d !== 'string' && d.company).map(d => d.company.toLowerCase()),
  ];
  res.json({ ids, companies });
});

app.post('/api/applied', (req, res) => {
  const { jobId, title, company, url, location } = req.body;
  if (!jobId) return res.status(400).json({ error: 'jobId required' });
  const data = loadData();
  if (!data.applied.find(j => j.jobId === jobId)) {
    data.applied.unshift({ jobId, title, company, url, location: location || '',
      appliedAt: new Date().toISOString() });
    saveData(data);
  }
  res.json({ success: true });
});

app.delete('/api/applied/:jobId', (req, res) => {
  const data = loadData();
  data.applied = data.applied.filter(j => j.jobId !== req.params.jobId);
  saveData(data);
  res.json({ success: true });
});

app.post('/api/dismiss', (req, res) => {
  const { jobId, company } = req.body;
  if (!jobId) return res.status(400).json({ error: 'jobId required' });
  const data = loadData();
  const existingIds = data.dismissed.map(d => typeof d === 'string' ? d : d.jobId);
  if (!existingIds.includes(jobId)) {
    data.dismissed.push(company ? { jobId, company } : jobId);
    saveData(data);
  }
  res.json({ success: true });
});

app.get('/applied', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'applied.html'));
});

// ─── Job description ───────────────────────────────────────────────────────

app.post('/api/job-description', async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL required' });
  if (url.includes('glassdoor')) return fetchGlassdoorDescription(url, res);
  return fetchLinkedInDescription(url, res);
});

async function fetchLinkedInDescription(url, res) {
  const hasAuth = fs.existsSync(AUTH_FILE);
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const ctx = await browser.newContext(hasAuth ? { storageState: AUTH_FILE } : {});
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);
    const result = await page.evaluate(() => {
      const titleParts = document.title.split(' | ');
      const title = titleParts[0]?.trim() || '';
      const company = titleParts[1]?.trim() || '';
      let descEl =
        document.querySelector('[data-testid="expandable-text-box"]') ||
        document.querySelector('[data-test-id="job-description"]') ||
        document.querySelector('.jobs-description-content__text') ||
        document.querySelector('.show-more-less-html__markup');
      if (!descEl) {
        const h2 = [...document.querySelectorAll('h2')].find(h => /about the job/i.test(h.textContent));
        descEl = h2?.parentElement?.nextElementSibling || null;
      }
      if (descEl) descEl.querySelectorAll('button').forEach(b => b.remove());
      return { title, company, html: descEl?.innerHTML || '<p>Description not available.</p>' };
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (browser) await ctx.close().catch(() => {});
  }
}

async function fetchGlassdoorDescription(url, res) {
  const hasAuth = fs.existsSync(GLASSDOOR_AUTH_FILE);
  const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
  let browser;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ['--disable-blink-features=AutomationControlled'],
      ignoreDefaultArgs: ['--enable-automation'],
    });
    const ctx = await browser.newContext({
      ...(hasAuth ? { storageState: GLASSDOOR_AUTH_FILE } : {}),
      userAgent: UA,
    });
    await ctx.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    });
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(3000);
    for (const sel of ['[alt="Close"]', '[data-test="modal-close-btn"]', 'button[class*="CloseButton"]']) {
      const btn = await page.$(sel).catch(() => null);
      if (btn) { await btn.click().catch(() => {}); break; }
    }
    const result = await page.evaluate(() => {
      const raw = document.title.replace(/\s*[\|–-]\s*Glassdoor.*$/i, '');
      const parts = raw.split(/\s+-\s+/);
      const title = parts[0]?.trim() || '';
      const company = parts[1]?.trim() || '';
      let descEl =
        document.querySelector('[data-test="jobDescriptionContent"]') ||
        document.querySelector('[class*="JobDetails_jobDescription"]') ||
        document.querySelector('#JobDescriptionContainer') ||
        document.querySelector('.desc');
      if (descEl) descEl.querySelectorAll('button, [class*="ShowMore"]').forEach(b => b.remove());
      return { title, company, html: descEl?.innerHTML || '<p>Description not available. Try opening the job directly on Glassdoor.</p>' };
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  } finally {
    if (browser) await ctx.close().catch(() => {});
  }
}

// ─── Easy Apply ────────────────────────────────────────────────────────────

const applyJobs = {};

app.get('/api/apply-status/:jobId', (req, res) => {
  res.json(applyJobs[req.params.jobId] || { state: 'idle', message: '' });
});

app.post('/api/easy-apply', async (req, res) => {
  const { url, jobId } = req.body;
  if (!url || !jobId) return res.status(400).json({ error: 'URL and jobId required' });

  const isGlassdoor = url.includes('glassdoor') || String(jobId).startsWith('gd_');

  if (isGlassdoor) {
    if (!fs.existsSync(GLASSDOOR_AUTH_FILE)) {
      return res.status(401).json({ error: 'Please connect Glassdoor first to use Easy Apply.' });
    }
    if (applyJobs[jobId]?.state === 'running') return res.json({ message: 'Already in progress.' });
    applyJobs[jobId] = { state: 'running', message: 'Opening browser…' };
    res.json({ started: true });
    runGlassdoorEasyApply(jobId, url).catch(err => {
      applyJobs[jobId] = { state: 'error', message: `Error: ${err.message}` };
    });
    return;
  }

  if (!fs.existsSync(AUTH_FILE)) {
    return res.status(401).json({ error: 'Please connect LinkedIn first to use Easy Apply.' });
  }
  if (applyJobs[jobId]?.state === 'running') {
    return res.json({ message: 'Already in progress.' });
  }

  applyJobs[jobId] = { state: 'running', message: 'Opening browser…' };
  res.json({ started: true });

  (async () => {
    let ctx;
    try {
      // Kill any Chrome that still holds the profile lock from a previous session
      killProfileChrome();
      await waitMs(600);
      // Use the same persistent Chrome profile as setup — LinkedIn sees a returning browser
      ctx = await chromium.launchPersistentContext(LI_PROFILE_DIR, {
        headless: false,
        channel: 'chrome',
        args: ['--start-maximized', '--disable-blink-features=AutomationControlled'],
        ignoreDefaultArgs: ['--enable-automation'],
        viewport: null,
      });

      const page = await ctx.newPage();

      applyJobs[jobId].message = 'Opening job page…';
      await page.goto(url, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(3500);

      // Check where LinkedIn landed us after navigation
      const finalUrl = page.url();
      if (finalUrl.includes('/login') || finalUrl.includes('/authwall') || finalUrl.includes('/checkpoint')) {
        if (fs.existsSync(AUTH_FILE)) fs.unlinkSync(AUTH_FILE);
        applyJobs[jobId] = { state: 'error', message: 'LinkedIn session expired. Please reconnect LinkedIn and try again.' };
        await ctx.close().catch(() => {});
        return;
      }
      if (!finalUrl.includes('/jobs/view/')) {
        applyJobs[jobId] = { state: 'error', message: 'This job posting is no longer available on LinkedIn — it may have been filled or removed.' };
        await ctx.close().catch(() => {});
        return;
      }

      // Find Easy Apply button — LinkedIn uses various selectors and aria-labels
      applyJobs[jobId].message = 'Looking for Easy Apply…';
      const EASY_APPLY_SELECTORS = [
        'a[aria-label*="Easy Apply"]',
        'button[aria-label*="Easy Apply"]',
        '.jobs-apply-button--top-card',
        '.jobs-s-apply button',
        'button.jobs-apply-button',
        '.jobs-apply-button',
        'button:has-text("Easy Apply")',
        'a:has-text("Easy Apply")',
        '[data-control-name*="apply"]',
      ];

      let applyBtn = null;
      for (const sel of EASY_APPLY_SELECTORS) {
        applyBtn = await page.$(sel).catch(() => null);
        if (applyBtn) break;
      }

      // If not found yet, wait a bit more and retry (page might still be loading)
      if (!applyBtn) {
        await page.waitForTimeout(2000);
        for (const sel of EASY_APPLY_SELECTORS) {
          applyBtn = await page.$(sel).catch(() => null);
          if (applyBtn) break;
        }
      }

      if (!applyBtn) {
        const alreadyApplied = await page.evaluate(() =>
          /application submitted/i.test(document.body.innerText)
        ).catch(() => false);
        if (alreadyApplied) {
          applyJobs[jobId] = { state: 'already_applied', message: 'Application already submitted.' };
        } else {
          applyJobs[jobId] = { state: 'error', message: 'Easy Apply button not found. This job may require applying on the company site.' };
        }
        await ctx.close().catch(() => {});
        return;
      }

      const btnText = (await applyBtn.textContent().catch(() => '') || '').trim();
      const ariaLabel = (await applyBtn.getAttribute('aria-label').catch(() => '') || '').trim();
      const isEasyApply = /easy apply/i.test(btnText) || /easy apply/i.test(ariaLabel);

      if (!isEasyApply) {
        applyJobs[jobId] = { state: 'error', message: 'This job does not support Easy Apply — it redirects to the company website.' };
        await ctx.close().catch(() => {});
        return;
      }

      // Start watching for "already applied" indicators BEFORE navigating,
      // so we catch text that appears briefly during redirects.
      const NAV_SELECTOR = 'button[aria-label="Continue to next step"], button[aria-label="Review your application"], button[aria-label="Submit application"]';
      const submittedWatch = page.waitForFunction(
        () => /application submitted|you've applied|already applied/i.test(document.body.innerText),
        { timeout: 20000 }
      ).then(() => 'submitted').catch(() => null);

      // Navigate directly to apply URL — more reliable than clicking <a> and waiting
      applyJobs[jobId].message = 'Opening apply form…';
      const applyHref = await applyBtn.getAttribute('href').catch(() => null);
      if (applyHref) {
        await page.goto(applyHref, { waitUntil: 'domcontentloaded' });
      } else {
        await applyBtn.click();
      }

      // Immediate check after navigation settles
      const quickText = await page.evaluate(() => document.body.innerText).catch(() => '');
      if (/application submitted|you've applied|already applied/i.test(quickText)) {
        applyJobs[jobId] = { state: 'already_applied', message: 'Application already submitted.' };
        await ctx.close().catch(() => {});
        return;
      }

      // Wait for the form to actually render, racing against "submitted" text
      applyJobs[jobId].message = 'Waiting for form to load…';
      const loadResult = await Promise.race([
        page.waitForSelector(NAV_SELECTOR, { timeout: 15000 }).then(() => 'form'),
        submittedWatch,
        page.waitForFunction(
          () => /application submitted|you've applied|already applied/i.test(document.body.innerText),
          { timeout: 15000 }
        ).then(() => 'submitted'),
      ]).catch(() => 'timeout');

      if (loadResult === 'submitted') {
        applyJobs[jobId] = { state: 'already_applied', message: 'Application already submitted.' };
        await ctx.close().catch(() => {});
        return;
      }
      if (loadResult === 'timeout') {
        applyJobs[jobId] = { state: 'partial', message: 'Apply form did not load — please complete manually in the browser window.' };
        return;
      }

      // Multi-step form loop
      const MAX_STEPS = 10;
      for (let step = 1; step <= MAX_STEPS; step++) {
        applyJobs[jobId].message = `Filling form, step ${step}…`;
        await autoFillStep(page);

        const submitBtn = await page.$('button[aria-label="Submit application"]').catch(() => null);
        if (submitBtn) {
          applyJobs[jobId].message = 'Submitting application…';
          await submitBtn.scrollIntoViewIfNeeded().catch(() => {});
          await submitBtn.click();
          await page.waitForTimeout(2000);
          applyJobs[jobId] = { state: 'success', message: 'Application submitted successfully! 🎉' };
          await ctx.close().catch(() => {});
          return;
        }

        const nextBtn = await page.$(NAV_SELECTOR).catch(() => null);

        if (!nextBtn) {
          applyJobs[jobId] = { state: 'partial', message: 'Reached a step that needs your input — please complete it in the browser window.' };
          return;
        }

        await nextBtn.scrollIntoViewIfNeeded().catch(() => {});
        await nextBtn.click();
        // Wait for next step to render instead of fixed sleep
        await page.waitForTimeout(500);
        await page.waitForSelector(NAV_SELECTOR, { timeout: 8000 }).catch(() => {});
      }

      applyJobs[jobId] = { state: 'partial', message: 'Form has many steps — please finish in the browser window.' };
    } catch (err) {
      applyJobs[jobId] = { state: 'error', message: `Error: ${err.message}` };
      if (ctx) await ctx.close().catch(() => {});
    }
  })();
});

async function runGlassdoorEasyApply(jobId, url) {
  let ctx;
  try {
    killGlassdoorChrome();
    await waitMs(600);
    ctx = await chromium.launchPersistentContext(GD_PROFILE_DIR, {
      headless: false,
      channel: 'chrome',
      args: ['--start-maximized', '--disable-blink-features=AutomationControlled'],
      ignoreDefaultArgs: ['--enable-automation'],
      viewport: null,
    });
    const page = await ctx.newPage();

    applyJobs[jobId].message = 'Opening job page…';
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(3000);

    // Dismiss any sign-up / cookie modals
    for (const sel of [
      '[data-test="modal-close-btn"]', '[alt="Close"]',
      'button[class*="CloseButton"]', '.modal_closeIcon',
      'button[aria-label="Close"]', '[class*="modal"] button[class*="close"]',
    ]) {
      const btn = await page.$(sel).catch(() => null);
      if (btn) { await btn.click().catch(() => {}); await page.waitForTimeout(400); break; }
    }

    // Check for "already applied" before looking for the button
    const preText = await page.evaluate(() => document.body.innerText).catch(() => '');
    if (/you applied|application submitted|already applied/i.test(preText)) {
      applyJobs[jobId] = { state: 'already_applied', message: 'Application already submitted.' };
      await ctx.close().catch(() => {}); return;
    }

    // Find Easy Apply button
    applyJobs[jobId].message = 'Looking for Easy Apply…';
    const GD_APPLY_SELECTORS = [
      '[data-test="easyApply"]',
      '[data-test="apply-btn"]',
      'button[class*="EasyApply"]',
      'a[class*="EasyApply"]',
      'button:has-text("Easy Apply")',
      'a:has-text("Easy Apply")',
      'button:has-text("Apply Now")',
      'a:has-text("Apply Now")',
    ];
    let applyBtn = null;
    for (const sel of GD_APPLY_SELECTORS) {
      applyBtn = await page.$(sel).catch(() => null);
      if (applyBtn) break;
    }
    // Extra wait + retry
    if (!applyBtn) {
      await page.waitForTimeout(2000);
      for (const sel of GD_APPLY_SELECTORS) {
        applyBtn = await page.$(sel).catch(() => null);
        if (applyBtn) break;
      }
    }
    if (!applyBtn) {
      applyJobs[jobId] = { state: 'error', message: 'Easy Apply not available for this job — it may require applying on the company site.' };
      await ctx.close().catch(() => {}); return;
    }

    // Click Easy Apply — it usually opens a modal or new page
    applyJobs[jobId].message = 'Opening apply form…';
    const applyHref = await applyBtn.getAttribute('href').catch(() => null);
    if (applyHref && applyHref !== '#') {
      await page.goto(applyHref, { waitUntil: 'domcontentloaded' });
    } else {
      await applyBtn.click();
    }
    await page.waitForTimeout(2000);

    // Check "already applied" right after opening the form
    const afterClickText = await page.evaluate(() => document.body.innerText).catch(() => '');
    if (/you applied|application submitted|already applied/i.test(afterClickText)) {
      applyJobs[jobId] = { state: 'already_applied', message: 'Application already submitted.' };
      await ctx.close().catch(() => {}); return;
    }

    // If the page navigated away from Glassdoor to a company site, hand off to user
    const currentUrl = page.url();
    if (!currentUrl.includes('glassdoor')) {
      applyJobs[jobId] = { state: 'partial', message: 'This job redirects to the company site — please complete the application in the browser window.' };
      return;
    }

    // Wait for the apply form / submit button to appear
    applyJobs[jobId].message = 'Waiting for form to load…';
    const GD_SUBMIT_SELECTORS = [
      'button[data-test="submit-btn"]',
      'button[data-test="apply-submit"]',
      'button[data-test="save-apply"]',
      'button:has-text("Submit Application")',
      'button:has-text("Submit")',
      'button[type="submit"]',
    ];
    const GD_SUBMIT_SEL = GD_SUBMIT_SELECTORS.join(', ');

    // Glassdoor forms can have multi-step "Continue" buttons too
    const GD_CONTINUE_SELECTORS = [
      'button[data-test="continue-btn"]',
      'button:has-text("Continue")',
      'button:has-text("Next")',
    ];

    const formResult = await Promise.race([
      page.waitForSelector(GD_SUBMIT_SEL, { timeout: 12000 }).then(() => 'form'),
      page.waitForSelector(GD_CONTINUE_SELECTORS.join(', '), { timeout: 12000 }).then(() => 'form'),
      page.waitForFunction(
        () => /you applied|application submitted|already applied/i.test(document.body.innerText),
        { timeout: 12000 }
      ).then(() => 'submitted'),
    ]).catch(() => 'timeout');

    if (formResult === 'submitted') {
      applyJobs[jobId] = { state: 'already_applied', message: 'Application already submitted.' };
      await ctx.close().catch(() => {}); return;
    }
    if (formResult === 'timeout') {
      applyJobs[jobId] = { state: 'partial', message: 'Apply form did not load — please complete it in the browser window.' };
      return;
    }

    // Multi-step form loop (Glassdoor can have Continue → Continue → Submit)
    const MAX_STEPS = 8;
    for (let step = 1; step <= MAX_STEPS; step++) {
      applyJobs[jobId].message = `Filling form, step ${step}…`;
      await autoFillGlassdoorStep(page);

      // Check for already-applied text mid-form
      const midText = await page.evaluate(() => document.body.innerText).catch(() => '');
      if (/you applied|application submitted|already applied/i.test(midText)) {
        applyJobs[jobId] = { state: 'already_applied', message: 'Application already submitted.' };
        await ctx.close().catch(() => {}); return;
      }

      // Try submit first
      let submitBtn = null;
      for (const sel of GD_SUBMIT_SELECTORS) {
        submitBtn = await page.$(sel).catch(() => null);
        if (submitBtn) break;
      }
      if (submitBtn) {
        // Pause if CAPTCHA is present before submitting
        const captchaOk = await waitForCaptcha(page, jobId);
        if (!captchaOk) {
          applyJobs[jobId] = { state: 'partial', message: 'CAPTCHA not solved in time — please submit manually in the browser window.' };
          return;
        }
        applyJobs[jobId].message = 'Submitting application…';
        await page.evaluate(btn => btn.click(), submitBtn);
        await page.waitForTimeout(3000);
        const finalText = await page.evaluate(() => document.body.innerText).catch(() => '');
        if (/submitted|applied|thank you|success/i.test(finalText)) {
          applyJobs[jobId] = { state: 'success', message: 'Application submitted successfully! 🎉' };
        } else {
          applyJobs[jobId] = { state: 'partial', message: 'Application sent — please verify in the browser window.' };
        }
        await ctx.close().catch(() => {}); return;
      }

      // Try continue/next
      let continueBtn = null;
      for (const sel of GD_CONTINUE_SELECTORS) {
        continueBtn = await page.$(sel).catch(() => null);
        if (continueBtn) break;
      }
      if (!continueBtn) {
        applyJobs[jobId] = { state: 'partial', message: 'Reached a step that needs your input — please complete it in the browser window.' };
        return;
      }
      // Check for CAPTCHA before continuing to next step too
      const captchaOk = await waitForCaptcha(page, jobId);
      if (!captchaOk) {
        applyJobs[jobId] = { state: 'partial', message: 'CAPTCHA not solved in time — please complete manually in the browser window.' };
        return;
      }
      await page.evaluate(btn => btn.click(), continueBtn);
      await page.waitForTimeout(1500);
    }

    applyJobs[jobId] = { state: 'partial', message: 'Form has many steps — please finish it in the browser window.' };
  } catch (err) {
    applyJobs[jobId] = { state: 'error', message: `Error: ${err.message}` };
    if (ctx) await ctx.close().catch(() => {});
  }
}

async function waitForCaptcha(page, jobId) {
  const hasCaptcha = await page.evaluate(() => !!(
    document.querySelector('iframe[src*="recaptcha"]') ||
    document.querySelector('iframe[src*="hcaptcha"]') ||
    document.querySelector('.g-recaptcha') ||
    /select all (squares|images|photos)|i'm not a robot|verify you are human|pick all/i.test(document.body.innerText)
  )).catch(() => false);

  if (!hasCaptcha) return true;

  applyJobs[jobId].message = 'CAPTCHA detected — please solve it in the browser window. Will continue automatically once done…';
  try {
    await page.waitForFunction(() => !(
      document.querySelector('iframe[src*="recaptcha"]') ||
      document.querySelector('iframe[src*="hcaptcha"]') ||
      document.querySelector('.g-recaptcha') ||
      /select all (squares|images|photos)|i'm not a robot|verify you are human|pick all/i.test(document.body.innerText)
    ), { timeout: 180_000 });
    return true;
  } catch {
    return false; // user didn't solve in 3 min
  }
}

async function autoFillGlassdoorStep(page) {
  try {
    // Fill text inputs
    const TEXT_ANSWERS = [
      { match: /linkedin/i,                                    value: 'https://www.linkedin.com/in/irina-zhuravleva-23576925b/' },
      { match: /salary|expected|compensation/i,               value: '50000' },
      { match: /notice period|start date|availability/i,      value: '1 month' },
      { match: /phone|mobile/i,                               value: '' }, // leave blank if unknown
      { match: /cover letter/i,                               value: '' }, // leave blank
    ];

    const textInputs = await page.$$('input[type="text"], input[type="tel"], input:not([type]), textarea');
    for (const inp of textInputs) {
      const label = await inp.evaluate(el => {
        const id = el.id;
        if (id) {
          const lbl = document.querySelector(`label[for="${id}"]`);
          if (lbl) return lbl.textContent.trim();
        }
        return el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.name || '';
      }).catch(() => '');
      const val = await inp.inputValue().catch(() => '');
      if (!val) {
        const match = TEXT_ANSWERS.find(a => a.match.test(label));
        if (match && match.value) await inp.fill(match.value).catch(() => {});
      }
    }

    // Dropdowns: pick first real option
    const selects = await page.$$('select');
    for (const sel of selects) {
      const val = await sel.inputValue().catch(() => '');
      if (!val) {
        await sel.evaluate(s => {
          const opt = [...s.options].find(o => o.value && !/select|choose|pick/i.test(o.text));
          if (opt) s.value = opt.value;
          s.dispatchEvent(new Event('change', { bubbles: true }));
        }).catch(() => {});
      }
    }

    // Yes/No radio buttons
    const fieldsets = await page.$$('fieldset');
    for (const fs of fieldsets) {
      const legend = await fs.$eval('legend', el => el.textContent.trim()).catch(() => '');
      if (/sponsor|visa|authorized|eligible|permitted|legally/i.test(legend)) {
        const yes = await fs.$('label:has-text("Yes")').catch(() => null);
        if (yes) await yes.click().catch(() => {});
      }
    }
  } catch (err) {
    console.error('autoFillGlassdoorStep error:', err.message);
  }
}

async function autoFillStep(page) {
  try {
    // ── Known answers (never ask the user) ────────────────────────────────
    const TEXT_ANSWERS = [
      { match: /linkedin profile/i,                         value: 'https://www.linkedin.com/in/irina-zhuravleva-23576925b/' },
      { match: /salary expectation/i,                       value: '50 000' },
      { match: /currently based|living in the uk/i,         value: 'Yes' },
      { match: /notice period/i,                            value: '1 month' },
    ];

    // Fill text inputs by label
    const textInputs = await page.$$('input[type="text"], input:not([type])');
    for (const inp of textInputs) {
      const label = await inp.evaluate(el => {
        return el.labels?.[0]?.textContent?.trim() ||
               el.getAttribute('aria-label') ||
               el.getAttribute('placeholder') || '';
      }).catch(() => '');
      const val = await inp.inputValue().catch(() => '');
      if (!val) {
        const match = TEXT_ANSWERS.find(a => a.match.test(label));
        if (match) await inp.fill(match.value).catch(() => {});
      }
    }

    // Yes/No radio buttons (fieldsets)
    const fieldsets = await page.$$('fieldset');
    for (const fs of fieldsets) {
      const legend = await fs.$eval('legend', el => el.textContent.trim()).catch(() => '');

      if (/sponsor|visa/i.test(legend)) {
        // User wants Yes for visa/sponsorship
        const yes = await fs.$('label:has-text("Yes")');
        if (yes) await yes.click().catch(() => {});
      } else if (/authorized|legally (allowed|eligible|permitted)/i.test(legend)) {
        const yes = await fs.$('label:has-text("Yes")');
        if (yes) await yes.click().catch(() => {});
      } else if (/currently (in|located|based)|comfortable|agree|willing/i.test(legend)) {
        const yes = await fs.$('label:has-text("Yes")');
        if (yes) await yes.click().catch(() => {});
      }
    }

    // Number inputs: fill blanks with 5 (years of experience)
    const numInputs = await page.$$('input[type="number"]');
    for (const inp of numInputs) {
      const val = await inp.inputValue().catch(() => '');
      if (!val) await inp.fill('5').catch(() => {});
    }

    // Dropdowns: pick first real option if blank
    const selects = await page.$$('select');
    for (const sel of selects) {
      const val = await sel.inputValue().catch(() => '');
      if (!val) {
        await sel.evaluate(s => {
          const opt = [...s.options].find(o => o.value && !/select|choose|pick/i.test(o.text));
          if (opt) s.value = opt.value;
          s.dispatchEvent(new Event('change', { bubbles: true }));
        }).catch(() => {});
      }
    }

    // Uncheck "Follow company" to avoid noise
    const followLabel = await page.$('label:has-text("Follow")').catch(() => null);
    if (followLabel) {
      const cb = await followLabel.$('input[type="checkbox"]').catch(() => null);
      if (cb && await cb.isChecked().catch(() => false)) await cb.uncheck().catch(() => {});
    }
  } catch (err) {
    console.error('autoFillStep error:', err.message);
  }
}

// ───────────────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`\n✨  LinkedIn Job Finder`);
  console.log(`    http://localhost:${PORT}\n`);
});
