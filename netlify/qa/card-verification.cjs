const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {launch,zero}=require('./gate.cjs');
const {checkEarnings}=require('./qa-earn.cjs');
const prod=process.argv[2]==='live', local=process.argv[2]==='local';
const origin=prod?'https://eaglevision.digital':local?'https://localhost:3443':'https://deploy-preview-11--eaglevisiondigital.netlify.app';
const hub=origin+'/brand-hub/',base=hub+'kelsea/';
const code=local?readFileSync('../.testcode','utf8'):process.env.BRAND_HUB_ACCESS_CODE;
const expected={
  eagle:[base+'eagle-vision-ev-icon-transparent.png','5b4aae35b99082a6e759d1b95f315decabdea5ec3adf4e74ac280db2d6366c47'],
  renew:[base+'renew-u-horizontal-corrected-v2.png','813a5d6e3c3be0c09e2d137d918a404b240596edb1525e51a1890aea705dddc7'],
  compact:[hub+'renew-u/assets/renew-u-cycle-app-icon.webp']
};
const paths=[base,base+'earnings.mjs',...Object.values(expected).map(x=>x[0])];
const checkWidth=async page=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
async function covers(page,width){
  const cards=page.locator('.book-card');
  await cards.first().waitFor();
  assert.equal(await cards.count(),3);
  const keys=['boss','renew','eagle'];
  assert.deepEqual(await cards.evaluateAll(ns=>ns.map(n=>n.getAttribute('href'))),keys.map(x=>'#'+x));
  for(const [index,name] of keys.entries()){
    const el=cards.nth(index);
    const art=el.locator('.art');
    const frame=await art.boundingBox();
    assert.equal(await el.evaluate(n=>getComputedStyle(n).borderRadius),'18px');
    assert.equal(await art.locator('span').textContent(),'0'+(index+1));
    if(width===390)assert(Math.abs(frame.width-103.234375)<1&&Math.abs(frame.height-114)<1);
    if(width===1440)assert(Math.abs(frame.width-374)<1&&Math.abs(frame.height-154.265625)<1);
    if(!expected[name])continue;
    const [src,sha]=expected[name==='renew'&&width<=680?'compact':name];
    assert.equal(await art.locator('svg').count(),0);
    const img=art.locator('img');
    if(local&&src.startsWith(hub)&&!src.startsWith(base))continue; // Local fixtures contain no guide assets.
    const [w,h,fit,url]=await img.evaluate(async i=>{
      await i.decode();
      return [i.naturalWidth,i.naturalHeight,getComputedStyle(i).objectFit,i.currentSrc];
    });
    assert.equal(url,src);assert.equal(fit,'contain');assert(w>0&&h>0);
    const box=await img.boundingBox(),badge=await art.locator('span').boundingBox();
    assert(box.x>=frame.x-1&&box.y>=frame.y-1&&box.x+box.width<=frame.x+frame.width+1&&box.y+box.height<=frame.y+frame.height+1);
    const inkLeft=box.x+(box.width-Math.min(box.width,box.height*w/h))/2;
    assert(inkLeft>=badge.x+badge.width||box.y>=badge.y+badge.height);
    const response=await page.request.get(src,{maxRedirects:0});
    assert.equal(response.status(),200);
    assert.equal(response.headers()['content-type'],src.endsWith('.webp')?'image/webp':src.endsWith('.jpg')?'image/jpeg':'image/png');
    assert.match(response.headers()['cache-control'],/no-store/);
    if(sha)assert.equal(createHash('sha256').update(await response.body()).digest('hex'),sha);
    console.log(width,name,w,h,'approved source and layout verified');
  }
  await checkWidth(page);
  for(const key of keys){
    await page.locator('.book-card.'+key).click();
    await page.locator('.sheet').waitFor();
    assert(page.url().startsWith(base+'#'+key+'/'));
    await page.locator('nav a[href="#home"]').click();
    await cards.first().waitFor();
  }
}
async function pay(page){
  await page.locator('nav a[href="#pay"]').click();
  await page.locator('[data-example]').waitFor();
  assert.equal(page.url(),base+'#pay');
  await page.reload();
  await page.locator('[data-example]').waitFor();
  const root=page.locator('.earn');
  assert(!/\bboss\b/i.test(await root.innerText()));
  assert.match(await root.locator('.earn-calculator h2').textContent(),/Renew U/);
  assert.match(await root.locator('[data-example]').textContent(),/100 clients paying for Renew U/);
  assert.equal(await root.locator('#earn-clients').inputValue(),'100');
  assert.equal(await root.locator('[data-month]').innerText(),'$600');
  assert.equal(await root.locator('[data-year]').innerText(),'$7,200');
  await checkWidth(page);
  await checkEarnings(page,assert);
  for(const count of [0,100,250,500,1000]){
    await page.locator('[data-count="'+count+'"]').click();
    const example=await root.locator('[data-example]').textContent();
    assert(example.includes('Renew U')&&!example.includes('BOSS'));
  }
}
(async()=>{
  const b=await launch();
  try{
    const guest=await b.newContext({ignoreHTTPSErrors:local});
    for(const url of paths){
      assert.equal((await guest.request.get(url,{maxRedirects:0})).status(),401);
      assert.equal((await guest.request.head(url,{maxRedirects:0})).status(),401);
    }
    for(const width of [390,1440]){
      const {page,context}=await zero(b,origin,code,width,false);
      await page.locator('a[href="/brand-hub/kelsea/"]').click();
      await covers(page,width);
      await pay(page);
      await page.getByRole('button',{name:'Sign out'}).click();
      await page.getByRole('heading',{name:'Unlock Brand Hub'}).waitFor();
      for(const url of paths)assert.equal((await page.request.get(url)).status(),401);
      await context.close();
    }
  }finally{await b.close()}
})().catch(e=>{
  if(local)console.error(e);
  console.error('Verification stopped',e.name,e.stack?.split('\n').find(line=>line.includes('at ')&&line.includes('card-verification.cjs:'))?.split('card-verification.cjs:').pop());
  process.exitCode=1;
});
