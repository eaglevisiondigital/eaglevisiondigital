const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {chromium}=require('playwright-core');
async function zero(browser, origin, code, width, testGuide=true){
  const context=await browser.newContext({timezoneId:"America/Chicago",viewport:{width,height:width<600?844:980},ignoreHTTPSErrors:origin.startsWith('https://localhost:')});
  const page=await context.newPage();
  page.setDefaultTimeout(30000);
  const root=origin+'/brand-hub/';
  await page.route("**/*",r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
  const gate=await page.goto(root);
  assert.equal(gate.status(),200);
  assert.equal(await page.locator('h1').innerText(),'Unlock Brand Hub');
  assert.equal(await page.locator('.index-link').count(),0);
  assert.equal((await context.request.get(root+'the-boss/')).status(),401);
  assert.equal((await context.request.get(root+'setup.md')).status(),401);
  console.log(width,'Unlock Brand Hub, signed-out guide and setup 401');
  assert.equal(page.url(),root);
  assert.equal(await page.locator('form').getAttribute('action'),'/brand-hub/');
  await page.getByLabel('Access code').fill(code);
  const login=page.waitForResponse(r=>r.url()===root&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Unlock'}).click();
  assert.equal((await login).status(),303);
  await page.locator('.index-link').first().waitFor();
  const cookie=(await context.cookies()).find(x=>x.name==='__Secure-brand_hub');
  assert(cookie?.secure&&cookie.httpOnly&&cookie.path==='/brand-hub'&&cookie.sameSite==='Lax');
  assert(Math.abs(cookie.expires-Date.now()/1000-2592000)<180);
  console.log(width,'Unlock 303 → hub, 30-day secure HttpOnly session');
  const guides=['eagle-vision-digital','eagle-vision-capital-systems','revitalized-academy','the-boss','global-propel','propel-contractor-suite','dustin-courageous','lockliel','remnant-nation','renew-u'];
  const hashes={};
  if(testGuide)for(const slug of guides){
    const link=page.locator('a[href="/brand-hub/'+slug+'/"]');
    assert.equal(await link.count(),1);
    const [response]=await Promise.all([page.waitForResponse(r=>r.url()===root+slug+'/'),link.click()]);
    await page.waitForURL(root+slug+'/');
    await page.getByRole('heading',{level:1,name:/Brand Guide$/}).waitFor();
    assert.equal(response.status(),200);
    const markup=(await response.text()).replace(/nonce="[^"]+"/g,'nonce=""');
    hashes[slug]=createHash('sha256').update(markup).digest('hex');
    assert(await page.locator('.panel').count()>=1);
    await page.locator('.home-link').click();
    await page.waitForURL(root);
  }
  console.log(width,'guide checks',Object.keys(hashes).length);
  return {page,context,hashes};
}
async function launch(){
  const {default:runtime}=await import('@sparticuz/chromium');
  return chromium.launch({executablePath:await runtime.executablePath(),
    args:runtime.args.filter(f=>!f.startsWith('--single-process')&&!f.startsWith('--disable-web-security')),
    headless:true});
}
module.exports={zero,launch};
if(require.main===module)(async()=>{
  const code=process.env.BRAND_HUB_ACCESS_CODE;
  assert(code);
  const browser=await launch();
  try{
    let baseline;
    for(const width of [390,1440]){
      const {page,context,hashes}=await zero(browser,'https://eaglevision.digital',code,width);
      if(baseline)assert.deepEqual(hashes,baseline);
      baseline=hashes;
      await page.getByRole('button',{name:'Sign out'}).click();
      await page.getByRole('heading',{name:'Unlock Brand Hub'}).waitFor();
      await context.close();
    }
  }finally{await browser.close()}
})().catch(error=>{
  // Do not print authenticated page content, requests, or form values.
  console.error('Gate check failed',error.name,error.stack?.split('\n').find(line=>line.includes('at ')&&line.includes('gate.cjs:'))?.split('gate.cjs:').pop());
  process.exitCode=1;
});
