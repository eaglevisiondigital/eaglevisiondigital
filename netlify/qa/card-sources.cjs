const {launch,zero}=require('./gate.cjs');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
(async()=>{
 const origin='https://eaglevision.digital';
 const browser=await launch();
 try{
   const {page}=await zero(browser,origin,process.env.BRAND_HUB_ACCESS_CODE,390,false);
   await page.locator('a[href="/brand-hub/kelsea/"]').click();
   await page.locator('.covers').waitFor();
   for (const path of ['the-boss/assets/boss-plus-icon.jpg','the-boss/assets/boss-plus-approved.png','renew-u/assets/renew-u-cycle-app-icon.webp','eagle-vision-digital/assets/eagle-vision-ev-icon-transparent.png']){
     const r=await page.request.get(origin+'/brand-hub/'+path,{maxRedirects:0});
     assert([200,404].includes(r.status()));
     if(r.ok())assert.match(r.headers()['content-type'],/^image\//);
   }
   const pay=await page.request.get(origin+'/brand-hub/kelsea/earnings.mjs');
   assert(createHash('sha256').update(await pay.body()).digest('hex')==='105b92f95c3d131ed9fe75db66310101a00dbe3a1f3b1e6834aacacf5bd5db3e');
   await page.locator('nav a[href="#pay"]').click();
   await page.locator('#earn-clients').waitFor();
   assert.equal(await page.locator('#earn-clients').inputValue(),'100');
   await page.getByRole('button',{name:'Sign out'}).click();
   await page.getByRole('heading',{name:'Unlock Brand Hub'}).waitFor();
 }finally{await browser.close()}
})().catch(e=>{console.error(e.name);process.exitCode=1});
