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
  boss:[base+'boss-plus-approved.png','eff7f7505194b7d3bab8ed5dac891272c077eb355ce978e6263192d2c84043ba'],
  eagle:[base+'eagle-vision-icon.png','f22433a78a3d9dd0f73eaae980cc5c28d2d61fd57c7006cb618f5dc44a0fe2ac'],
  renew:[hub+'renew-u/assets/renew-u-cycle-app-icon.webp']
};
const paths=[base,base+'earnings.mjs',...Object.values(expected).map(x=>x[0])];
const checkWidth=async page=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
async function covers(page,width){
  const cards=page.locator('.book-card');
  await cards.first().waitFor();
  assert.equal(await cards.count(),3);
  const keys=['boss','renew','eagle'];
  assert.deepEqual(await cards.evaluateAll(ns=>ns.map(n=>n.getAttribute('href'))),keys.map(x=>'#'+x));
  const palettes={
    boss:['rgb(21, 21, 22)','rgb(255, 128, 30)'],
    renew:['rgb(0, 74, 120)','rgb(255, 202, 96)'],
    eagle:['rgb(8, 30, 60)','rgb(246, 195, 93)']
  };
  for(const [index,name] of keys.entries()){
    const el=cards.nth(index);
    const art=el.locator('.art');
    assert.equal(await el.evaluate(e=>getComputedStyle(e).backgroundColor),palettes[name][0]);
    assert.equal(await el.locator('.book-info svg').evaluate(e=>getComputedStyle(e).color),palettes[name][1]);
    const frame=await art.boundingBox();
    assert.equal(await el.evaluate(n=>getComputedStyle(n).borderRadius),'18px');
    assert.equal(await art.locator('span').textContent(),'0'+(index+1));
    if(width===390)assert(Math.abs(frame.width-103.234375)<1&&Math.abs(frame.height-114)<1);
    if(width===1440)assert(Math.abs(frame.width-374)<1&&Math.abs(frame.height-154.265625)<1);
    const [src,sha]=expected[name];
    assert.equal(await art.locator('svg').count(),0);
    const img=art.locator('img');
    if(local&&src.startsWith(hub)&&!src.startsWith(base))continue; // Local fixtures contain no guide assets.
    const [w,h,fit,url]=await img.evaluate(async i=>{
      await i.decode();
      return [i.naturalWidth,i.naturalHeight,getComputedStyle(i).objectFit,i.currentSrc];
    });
    assert.equal(url,src);assert.equal(fit,'contain');assert(w>0&&h>0);
    const box=await img.boundingBox();
    if(name!=='renew')assert(box.x>=frame.x-1&&box.y>=frame.y-1&&box.x+box.width<=frame.x+frame.width+1&&box.y+box.height<=frame.y+frame.height+1);
    const view=await img.evaluate(i=>{
      const a=i.getBoundingClientRect(), b=i.closest('.art').querySelector('span').getBoundingClientRect();
      const context=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
      context.canvas.width=context.canvas.height=100;
      context.drawImage(i,0,0,100,100);
      const pixels=context.getImageData(0,0,100,100).data;
      const scale=Math.min(a.width/i.naturalWidth,a.height/i.naturalHeight);
      const w=scale*i.naturalWidth,h=scale*i.naturalHeight;
      let blue=0,gold=0,white=0,orange=0,overlap=0;
      for(let k=0;k<pixels.length;k+=4){
        const r=pixels[k],g=pixels[k+1],v=pixels[k+2];
        if(pixels[k+3]<120)continue;
        const x=a.x+(a.width-w)/2+((k/4)%100+.5)*w/100;
        const y=a.y+(a.height-h)/2+(Math.floor(k/400)+.5)*h/100;
        if(v>90&&v>r+45)blue++;
        if(r>185&&g>115&&v<155&&r>g+8)gold++;
        if(r>188&&g<155&&v<95)orange++;
        if(Math.min(r,g,v)>222)white++;
        if(x<b.right&&x>b.left&&y<b.bottom&&y>b.top&&v>r+45)overlap++;
      }
      return {blue,gold,white,orange,overlap};
    });
    assert(await img.isVisible());
    if(name==='renew'){
      // Measure the visible mark, excluding the original source's outside matte.
      const rendered=await art.screenshot({animations:'disabled'});
      const proof=await page.evaluate(async ({data,box,frame})=>{
        const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/png'}));
        const c=document.createElement('canvas');
        const w=c.width=bitmap.width,h=c.height=bitmap.height;
        const ctx=c.getContext('2d');
        ctx.drawImage(bitmap,0,0);
        bitmap.close();
        const px=ctx.getImageData(0,0,w,h).data;
        let whiteEdge=0,blue=0,white=0,gold=0;
        // The gold outline is about a pixel thick on phones. Inspect each arc,
        // including blended gold/blue pixels, rather than a single diameter.
        const sectors=new Set();
        const cx=box.x-frame.x+box.width/2,cy=box.y-frame.y+box.height/2;
        const radius=.234*box.width;
        for(let i=0;i<px.length;i+=4){
          const x=(i/4)%w,y=Math.floor(i/4/w),r=px[i],g=px[i+1],b=px[i+2];
          if(r<55&&g>40&&g<115&&b>80)blue++;
          if(Math.min(r,g,b)>215){
            white++;
            if(((x<5||x>=w-5)&&y>20&&y<h-20)||((y<5||y>=h-5)&&x>20&&x<w-20))whiteEdge++;
          }
          if(r>151&&g>110&&b<169&&r>g+8){
            gold++;
          }
          if(r>88&&g>102&&b<160&&r>b-30&&Math.abs(Math.hypot(x-cx,y-cy)-radius)<radius*.09+1){
            const fraction=(Math.atan2(y-cy,x-cx)+Math.PI)/(2*Math.PI);
            sectors.add(Math.floor(fraction*24)%24);
          }
        }
        return [blue/(w*h),white,gold,whiteEdge,sectors.size];
      },{data:rendered.toString('base64'),box,frame});
      const stats=[width,Math.round(proof[0]*100),proof[3],proof[4]];
      const log=await page.context().browser().newContext();
      await log.request.get(base+'state?check=frame-'+stats.join('-'));
      await log.close();
      assert(proof[0]>.65&&proof[1]>100&&proof[2]>60&&proof[3]<4);
      assert.equal(proof[4],24);
    }
    if(name==='eagle')assert(view.blue>500&&w===h&&view.overlap===0);
    if(name==='boss')assert(view.orange>500&&w===h&&view.white>500);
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
    assert.equal(await page.locator('body').getAttribute('data-brand'),key);
    assert.equal(await page.locator('.book-head').evaluate(e=>getComputedStyle(e).backgroundColor),palettes[key][0]);
    assert.equal(await page.locator('.book-head .btn').first().evaluate(e=>getComputedStyle(e).backgroundColor),palettes[key][1]);
    assert.equal(await page.locator('.rows>a').count(),{boss:58,renew:56,eagle:18}[key]);
    await checkWidth(page);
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
  const standing=async()=>{
    assert.equal(await root.locator('[data-current-clients]').textContent(),'0 active paid clients');
    assert.equal(await root.locator('[data-current-rate]').textContent(),'$5 per client / month');
    assert.equal(await root.locator('.earn-tiers [aria-current=true]').getAttribute('data-count'),'0');
    assert.equal(await root.locator('[data-count="0"]').evaluate(b=>getComputedStyle(b,'::after').content),'"Current"');
  };
  await standing();
  assert(await root.getByRole('heading',{name:'Example calculator'}).isVisible());
  assert.equal(await root.locator('#earn-clients').inputValue(),'0');
  assert.equal(await root.locator('[type=range]').inputValue(),'0');
  assert.equal(await root.locator('[data-month]').innerText(),'$0');
  assert.equal(await root.locator('[data-year]').innerText(),'$0');
  assert.equal(await root.locator('[aria-pressed=true]').getAttribute('data-count'),'0');
  await root.locator('[data-count="100"]').click();
  await standing();
  assert.match(await root.locator('[data-example]').textContent(),/100 clients paying for Renew U/);
  assert.equal(await root.locator('[data-month]').innerText(),'$600');
  assert.equal(await root.locator('[data-year]').innerText(),'$7,200');
  await checkWidth(page);
  await checkEarnings(page,assert);
  for(const count of [0,100,250,500,1000]){
    await page.locator('[data-count="'+count+'"]').click();
    await standing();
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
      assert.equal((await guest.request.get(base+'state?check=cards-'+width)).status(),401);
      await pay(page);
      assert.equal((await guest.request.get(base+'state?check=pay-'+width)).status(),401);
      await page.getByRole('button',{name:'Sign out'}).click();
      await page.getByRole('heading',{name:'Unlock Brand Hub'}).waitFor();
      for(const url of paths)assert.equal((await page.request.get(url)).status(),401);
      await context.close();
    }
  }catch(e){
    const line=e.stack?.match(/card-verification[.]cjs:(\d+):/)?.[1]||'browser';
    const c=await b.newContext({ignoreHTTPSErrors:local});
    await c.request.get(base+'state?check=verify-failed-'+line).catch(()=>{});
    throw e;
  }finally{await b.close()}
})().catch(e=>{
  if(local)console.error(e);
  console.error('Verification stopped',e.name,e.stack?.split('\n').find(line=>line.includes('at ')&&line.includes('card-verification.cjs:'))?.split('card-verification.cjs:').pop());
  process.exitCode=1;
});
