const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ storageState: '.auth.json' });
  const page = await ctx.newPage();

  await page.goto('https://www.linkedin.com/jobs/view/4426228897/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4000);
  await page.evaluate(() => window.scrollBy(0, 600));
  await page.waitForTimeout(2000);

  const result = await page.evaluate(() => {
    // Find "About the job" h2
    const h2 = [...document.querySelectorAll('h2')].find(h => /about the job/i.test(h.textContent));
    if (!h2) return { error: 'h2 not found' };

    // Walk up to find the section container, then grab everything after the h2
    const section = h2.closest('section') || h2.closest('[class]');
    
    // Get next sibling divs/sections after the h2 within its parent
    const parent = h2.parentElement;
    const siblings = [];
    let node = h2.nextElementSibling;
    while (node) {
      siblings.push({ tag: node.tagName, cls: node.className.slice(0, 40), text: node.textContent.trim().slice(0, 80) });
      node = node.nextElementSibling;
    }

    // Try: the div right after h2's parent
    const h2GrandParent = parent?.parentElement;
    const descCandidate = h2GrandParent?.nextElementSibling;

    return {
      h2Text: h2.textContent,
      h2ParentTag: parent?.tagName,
      h2ParentClass: parent?.className?.slice(0, 80),
      siblings,
      descCandidateClass: descCandidate?.className?.slice(0, 80),
      descCandidateText: descCandidate?.textContent?.trim().slice(0, 200),
      descCandidateHTML: descCandidate?.innerHTML?.slice(0, 400),
    };
  });

  console.log(JSON.stringify(result, null, 2));
  await browser.close();
})();
