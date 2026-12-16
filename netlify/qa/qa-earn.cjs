const digest = value => require('node:crypto').createHash('sha256').update(JSON.stringify(value)).digest('hex');
const created = new Map();
const date = '2026-12-16';

async function checkEarnings(page, assert) {
  await page.locator('nav a[href="#pay"]:visible').click();
  const root = page.locator('.earn');
  await root.locator('input[type=range]').waitFor();
  const text = (await root.innerText()).replace(/\s+/g, ' ');
  for (const term of ['Production pay', 'Founding Ambassador residual', 'recalculated monthly',
    'one month in arrears','Only active paid members count', 'Trial memberships never count']) assert(text.includes(term),term);
  const slider = root.locator('input[type=range]');
  const fmt = n => n.toLocaleString('en-US');
  const tiers = await root.locator('[data-count]').evaluateAll(items => items.map(item => [
    Number(item.dataset.count), Number(item.querySelector('strong').textContent.slice(1))]));
  assert.equal(tiers.length,5);
  // Verify the approved schedule independently of the calculator's displayed results.
  assert.equal(digest(tiers),'d22b0de2e2c51b22265bcd3c2ae715a47fc112023f6b3ed153790c1814e5fd2f');
  for (const [i, [base, rate]] of tiers.entries()) {
    await root.locator('[data-count="' + base + '"]').click();
    for (const offset of base ? [-1,0,1] : [0,1]) {
      const key = offset < 0 ? 'ArrowLeft' : base + offset === 0 ? 'Home' : 'ArrowRight';
      await slider.press(key);
      const n = base + offset;
      assert.equal(await slider.inputValue(), String(n));
      const index = n < base ? i - 1 : i;
      const monthly = n * tiers[index][1];
      assert.equal(await root.locator('#earn-clients').inputValue(), String(n));
      assert.equal(await root.locator('[data-month]').innerText(), '$' + fmt(monthly));
      assert.equal(await root.locator('[data-year]').innerText(), '$' + fmt(monthly*12));
      const next = tiers[index + 1];
      assert.equal(await root.locator('[data-next]').innerText(),
        next ? 'Next tier at ' + fmt(next[0]) + ' clients · $' + next[1] + ' each' : 'Top tier · $10 per client');
    }
    assert.equal(await root.locator('[aria-pressed=true] strong').innerText(), '$' + rate);
  }
  console.log('Your Pay: production and payout terms, slider, all five rates, next tiers and both residual amounts passed');
}

async function checkHours(page, assert, mode) {
  assert(['log', 'read', 'remove'].includes(mode));
  await page.locator('nav a[href="#hours"]:visible').click();
  const origin = new URL(page.url()).origin;
  const form = page.locator('.earn-form');
  await form.locator('[name=date]').fill(date);
  assert.match(await page.locator('.earn-nav h2').innerText(), /Dec 14\s*–\s*20, 2026/);
  const rows = page.locator('.earn-row');
  async function empty() {
    assert.equal(await rows.count(), 0, 'QA week must be empty');
    assert.equal(await page.locator('.earn [data-time]').innerText(), '0 hrs');
    assert.equal(await page.locator('.earn [data-pay]').innerText(), '$0');
  }
  async function write(button, action) {
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url() === origin + '/brand-hub/kelsea/state'
        && r.request().method() === 'POST' && r.request().postDataJSON().action === action),
      button.click(),
    ]);
    assert.equal(res.status(), 200);
    const {id} = res.request().postDataJSON();
    const {hours} = await res.json();
    assert.equal(hours.some(h => h.id === id && h.brand === 'eagle' && h.date === date && h.hours === 1), action === 'log');
    return id;
  }
  if (mode === 'log') {
    await empty();
    await form.locator('[name=brand]').selectOption({label:'Eagle Vision'});
    await form.locator('[name=hours]').fill('1');
    created.set(origin, await write(form.locator('[type=submit]'), 'log'));
  }
  const button = page.getByRole('button', {name:'Remove Eagle Vision hours for Wed, Dec 16, 1 hr', exact:true});
  await button.waitFor();
  assert.equal(await rows.count(), 1);
  assert(created.get(origin) && created.get(origin) === await button.getAttribute('data-remove'), 'Must be this run’s entry');
  assert.equal(await page.locator('.earn [data-time]').innerText(), '1 hr');
  assert.equal(digest(await page.locator('.earn [data-pay]').innerText()),'5798de80575cc620f2975285a2937ec9de1ce4046083dcd9a9483f1694114df6');
  if (mode === 'remove') {
    await button.click();
    const id = await write(page.getByRole('button', {name:'Remove entry', exact:true}), 'unlog');
    assert.equal(id, created.get(origin));
    await page.locator('.earn-empty').waitFor();
    await empty();
    created.delete(origin);
  }
  console.log('Hours log', mode, 'Eagle Vision Dec 16, 2026', mode === 'remove' ? 'cleared and $0' : '1 hour');
}

module.exports = {checkEarnings, checkHours};
