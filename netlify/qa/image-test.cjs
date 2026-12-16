const {createHash}=require('node:crypto');
const assert=require('node:assert/strict');
const {launch,zero}=require('./gate.cjs');

const suppliedMD5 = {
  'coach-mike-final.webp':'c2f6490b7eb5f748237516cedc440857',
  'coach-amy-final.webp':'f62e5fdc894cf00fc1bb38a9df1647f2'
};

async function verifyImages(page,origin) {
  const expected=require('./renew-images.json');
  const base=origin+'/brand-hub/kelsea/';
  const images=page.locator('.resource img');
  assert.equal(await images.count(),3);
  for (const [name,sha] of Object.entries(expected)) {
    const img=page.locator('.resource img[src="'+name+'"]');
    await img.scrollIntoViewIfNeeded();
    await img.evaluate(i=>i.decode());
    assert(await img.isVisible());
    assert.equal(await img.evaluate(i=>i.currentSrc),base+name);
    assert.equal(await img.evaluate(i=>!!i.closest('a')),false);
    const [width,height]=await img.evaluate(i=>[i.naturalWidth,i.naturalHeight]);
    assert(width>0&&height>0);
    if(suppliedMD5[name]){
      const rect=await img.boundingBox();
      assert(rect && rect.width>0 && Math.abs(rect.width*height/width-rect.height)<1);
      assert.equal(await img.evaluate(i=>getComputedStyle(i).objectFit),'contain');
      assert(rect.x>=0 && rect.x+rect.width<=page.viewportSize().width+1);
    }
    const request=await page.request.get(base+name,{maxRedirects:0});
    assert.equal(request.status(),200);
    assert.equal(request.headers()['content-type'],name.endsWith('.webp')?'image/webp':'image/png');
    assert.match(request.headers()['cache-control'],/no-store/);
    const bytes=await request.body();
    assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);
    if(suppliedMD5[name])assert.equal(createHash('md5').update(bytes).digest('hex'),suppliedMD5[name]);
    console.log(page.viewportSize().width,name,width,height,'displayed and SHA-256 verified');
  }
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
}

async function verifyPreview(){
  const origin='https://deploy-preview-9--eaglevisiondigital.netlify.app';
  const root=origin+'/brand-hub/kelsea/';
  const expected=require('./renew-images.json');
  const browser=await launch();
  try{
    const guest=await browser.newContext();
    for (const file of ['',...Object.keys(expected)]) {
      const response=await guest.request.get(root+file,{maxRedirects:0});
      assert.equal(response.status(),401);
      assert.equal((await guest.request.head(root+file,{maxRedirects:0})).status(),401);
    }
    await guest.close();
    for (const width of [390,1440]){
      const {page,context}=await zero(browser,origin,process.env.BRAND_HUB_ACCESS_CODE,width,false);
      await page.locator('a[href="/brand-hub/kelsea/"]').click();
      await page.locator('.book-card.renew').click();
      await page.locator('.launch a').click();
      await page.locator('.resource').waitFor();
      await verifyImages(page,origin);
      await page.getByRole('button',{name:'Sign out'}).click();
      await page.getByRole('heading',{name:'Unlock Brand Hub'}).waitFor();
      for(const file of Object.keys(expected))assert.equal((await page.request.get(root+file)).status(),401);
      await context.close();
    }
  }finally{await browser.close()}
}
module.exports={verifyImages};
if(require.main===module)verifyPreview().catch(error=>{
  console.error('Image verification failed', error.name,error.stack?.split('\n').find(line=>line.includes('at ')&&line.includes('image-test.cjs:'))?.split('image-test.cjs:').pop());
  process.exitCode=1;
});
