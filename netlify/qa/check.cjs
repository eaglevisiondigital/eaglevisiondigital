const {launch,zero} = require('./gate.cjs');
const {checkMedia} = require('./qa-media.cjs');
const {checkEarnings,checkHours} = require('./qa-earn.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {randomUUID} = require('node:crypto');

const local = process.argv[2]==='local';
const production = process.argv[2]==='live';
const origin = local ? 'https://localhost:3443' : production ? 'https://eaglevision.digital' : 'https://deploy-preview-9--eaglevisiondigital.netlify.app';
const base = origin+'/brand-hub/kelsea/';
const code=local ? fs.readFileSync('../.testcode','utf8') : process.env.BRAND_HUB_ACCESS_CODE;
const pause = () => new Promise(done=>setTimeout(done,local?0:65000));
const run = randomUUID().slice(0,8);
const testTitle = 'QA '+run;
const testScript = 'Script '+run+'\n[CUTAWAY: QA '+run+']';
const id='boss-1';
const get = async (p,path) => {
  const r=await p.request.get(base+path);
  assert.equal(r.status(),200);
  return r.json();
};
const button=(page,name)=>page.getByRole('button',{name,exact:true});
const checkWidth=async p=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
const openHome=async p=>{
  await p.locator('nav a[href="#home"]').click();
  await p.locator('.covers').waitFor();
};
const openBook=async(p,brand)=>{
  await openHome(p);
  await p.locator('.book-card.'+brand).click();
  await p.locator('.sheet').waitFor();
  await checkWidth(p);
};
async function denied(guest,urls) {
  for(const url of urls){
    const r=await guest.get(url,{maxRedirects:0});
    assert.equal(r.status(),401);
    assert.match(r.headers()['cache-control'],/no-store/);
    assert.equal((await guest.head(url,{maxRedirects:0})).status(),401);
  }
}
async function books(page, library) {
  await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin});
  await page.evaluate(()=>{window.print=()=>{window.printRequested=true;}});
  assert.deepEqual(library.books.map(b=>b.reels.length),[58,56,18]);
  for(const b of library.books){
    await openBook(page,b.id);
    assert.equal(await page.locator('.rows>a').count(),b.reels.length);
    assert.deepEqual(await page.locator('.rows>a>span:nth-child(2)').allTextContents(),b.reels.map(r=>r.title));
    const n=Number(page.url().split('/').pop()), reel=b.reels[n-1];
    assert.equal(await page.locator('.sheet h2').textContent(),reel.title);
    assert.equal(await page.locator('.script').textContent(),reel.script);
    assert.equal(await page.locator('.note p').textContent(),reel.note);
    await button(page,'Copy script').click();
    await page.waitForFunction(text=>navigator.clipboard.readText().then(s=>s===text),reel.script);
    await button(page,'Copy whole book').click();
    const {bookText}=await import('../kelsea/parse.mjs');
    await page.waitForFunction(text=>navigator.clipboard.readText().then(s=>s===text),bookText(b));
    await button(page,'Print book').click();
    await page.emulateMedia({media:'print'});
    assert(await page.evaluate(()=>window.printRequested));
    assert.equal(await page.locator('#print article:visible').count(),b.reels.length);
    assert.equal(await page.locator('button:visible').count(),0);
    const pdf=await page.pdf({format:'Letter'});
    assert(pdf.length>5000);
    await page.emulateMedia({media:'screen'});
    await page.evaluate(()=>{window.printRequested=false;window.dispatchEvent(new Event('afterprint'))});
    if(b.id==='eagle'){
      assert((await page.locator('.guide[open]').textContent()).includes('ElevenLabs'));
      for(const number of [2,6]){
        if(!await page.locator('.rail').evaluate(el=>el.open))await page.locator('.rail summary').click();
        await page.locator('.rows a[href="#eagle/'+number+'"]').click();
        await page.waitForFunction(t=>document.querySelector('.script')?.textContent===t,b.reels[number-1].script);
        assert.equal(await page.locator('.script .cue').count(),3);
      }
    }
  }
}

async function checkRenew(page,library) {
  await openBook(page,'renew');
  assert.match(await page.locator('.launch').textContent(),/first of the week/);
  await page.locator('.launch a').click();
  await page.locator('.resource').waitFor();
  const copy=await page.locator('.resource .prose').textContent();
  for(const line of library.members.split('\n').filter(Boolean))assert(copy.includes(line.replace(/^(?:#+ |\- )/,'')));
  await page.locator('.resource-top img').evaluate(i=>i.decode());
  const photos=await page.locator('.coaches img').evaluateAll(imgs=>Promise.all(imgs.map(async i=>{
    try{await i.decode();return i.naturalWidth>0}catch{return false}
  })));
  await checkWidth(page);
  await require('./image-test.cjs').verifyImages(page,origin);
  return photos.length===2&&photos.every(Boolean);
}

async function edit(page) {
  await button(page,'Edit reel').click();
  await page.locator('#editor input').fill(testTitle);
  await page.locator('#editor textarea').fill(testScript);
  await button(page,'Save changes').click();
  await page.locator('.badge').waitFor();
  await verifyEdit(page);
}
async function verifyEdit(page) {
  await page.locator('.badge').waitFor();
  assert.equal(await page.locator('.sheet h2').textContent(),testTitle);
  assert.equal(await page.locator('.script').textContent(),testScript);
  assert.equal(await page.locator('.script .cue').count(),1);
}
async function track(p,value){
  for(const step of ['recorded','edited','complete']){
    const box=p.locator('.steps input[name='+step+']');
    assert.equal(await box.isChecked(),!value);
    const [r]=await Promise.all([p.waitForResponse(r=>r.url()===base+'state'&&r.request().method()==='POST'),box.click()]);
    assert.equal(r.status(),200);
    await p.waitForFunction(key=>!document.querySelector('.steps input[name='+key+']').disabled,step);
    assert.equal(await box.isChecked(),value);
  }
}

async function runTest(){
  assert(code);
  const browser=await launch();
  const anonymous=await browser.newContext({ignoreHTTPSErrors:local});
  const guest=anonymous.request;
  let stage='gate', auth, files, entry, revision, baseline, fileBaseline, portraits;
  const log = async name=>{
    stage=name;
    console.log('Stage',name);
    // A signed-out read gives the deployment log a non-sensitive milestone.
    if(!local) assert.equal((await guest.get(base+'state?check='+name)).status(),401);
  };
  try {
    await denied(guest,['','state','files','library','app.mjs','studio.css','earnings.mjs','uploads.mjs','media/photo','media/'+id,'renew-u-horizontal-corrected-v2.png','coach-mike-final.webp','coach-amy-final.webp'].map(path=>base+path));
    assert.equal((await guest.post(base+'state',{data:{}})).status(),401);
    await log('denied');
    const first=await zero(browser,origin,code,390);
    const p=auth=first.page;
    // Real file saves may honor a server Retry-After longer than Playwright’s default.
    p.setDefaultTimeout(200000);
    await p.locator('a[href="/brand-hub/kelsea/"]').click();
    await p.locator('.covers').waitFor();
    await checkWidth(p);
    assert.equal((await p.request.post(base+'state',{data:{},headers:{origin:'https://example.invalid','x-kelsea-request':'1'}})).status(),403);
    baseline=await get(p,'state');fileBaseline=await get(p,'files');
    assert(!baseline.reels[id]&&!fileBaseline[id]&&!fileBaseline.photo);
    assert(!baseline.hours.some(h=>h.date>='2026-12-14'&&h.date<='2026-12-20'));
    const library=await get(p,'library');
    await log('mobile');
    await books(p,library);
    await log('books');
    portraits=await checkRenew(p,library);
    await log(portraits?'images':'missing-images');
    await checkEarnings(p,assert);
    await log('tiers');
    await openBook(p,'boss');
    assert.equal(p.url(),base+'#boss/1');
    const original=await p.locator('.sheet h2').textContent();
    const observe=page=>page.on('response',async res=>{
      if(res.request().method()!=='POST'||res.status()!==200||!res.url().startsWith(base))return;
      try {
        const body=await res.json();
        if(res.url()===base+'state'){
          const x=res.request().postDataJSON();
          if(x.action==='log')entry=x.id;
          if(x.id===id && body.reel) revision=body.reel.revision;
        }
        if(body.name&&body.id){
          files??={};
          files[body.name==='profile.jpg'?'photo':id]=body.id;
        }
      } catch{}
    });
    observe(p);
    await track(p,true);
    await log('progress');
    await edit(p);
    await log('edited');
    await pause();
    const urls=await checkMedia(p,assert,'add');
    await denied(guest,[urls.video,urls.photo,urls.video+'&download=1']);
    assert.equal((await guest.get(urls.video,{headers:{Range:'bytes=0-2'}})).status(),401);
    await log('uploaded');
    await checkHours(p,assert,'log');
    await log('logged');
    await pause();
    const second=await zero(browser,origin,code,1440);
    const d=second.page;
    observe(d);
    d.setDefaultTimeout(200000);
    assert.deepEqual(first.hashes,second.hashes);
    await d.locator('a[href="/brand-hub/kelsea/"]').click();
    await d.locator('.covers').waitFor();
    await d.reload();
    await d.locator('.covers').waitFor();
    assert.match(await d.locator('.book-card.boss p').textContent(),/^1 of 58 complete/);
    await d.locator('.book-card.boss').click();
    await d.locator('.rows a[href="#boss/1"]').click();
    await verifyEdit(d);
    assert.equal(await d.locator('.steps input:checked').count(),3);
    await checkWidth(d);
    await d.context().grantPermissions(['clipboard-read','clipboard-write'],{origin});
    await button(d,'Copy script').click();
    await d.waitForFunction(text=>navigator.clipboard.readText().then(s=>s===text),testScript);
    await button(d,'Copy whole book').click();
    await d.waitForFunction(text=>navigator.clipboard.readText().then(s=>s.includes(text)),testTitle);
    await log('persisted');
    await checkMedia(d,assert,'read');
    await log('played');
    await checkHours(d,assert,'read');
    await checkHours(d,assert,'remove');
    await checkEarnings(d,assert);
    await log('totals');
    await pause();
    await openBook(d,'boss');
    await d.locator('.rows a[href="#boss/1"]').click();
    await verifyEdit(d);
    await checkMedia(d,assert,'remove');
    await button(d,'Restore to original').click();
    await button(d,'Restore original').click();
    await d.locator('.badge').waitFor({state:'hidden'});
    assert.equal(await d.locator('.sheet h2').textContent(),original);
    await track(d,false);
    await d.reload();
    await d.locator('.sheet').waitFor();
    assert.deepEqual(await get(d,'state'),baseline);
    assert.deepEqual(await get(d,'files'),fileBaseline);
    await log('clean');
    assert.equal(await checkRenew(d,library),portraits);
    await pause();
    for(const page of [p,d]){
      await button(page,'Sign out').click();
      await page.getByRole('heading',{name:'Unlock Brand Hub'}).waitFor();
      assert.equal((await page.request.get(base+'state')).status(),401);
    }
    await log('signed-out');
    if(!local)assert(portraits,'Both approved portraits must render.');
  } catch(error){
    if(local)console.error(error);
    if(!local){
      const line=error.stack?.split('\n').find(s=>s.includes('at ')&&s.includes('.cjs:'))?.match(/(\w+)\.cjs:(\d+):/);
      await guest.get(base+'state?check=fail-'+stage+'-'+(line?line[1]+line[2]:'browser')).catch(()=>{});
    }
    if(auth&&baseline&&fileBaseline&&stage!=='signed-out'){
      await pause();
      const post=(path,data)=>auth.request.post(base+path,{headers:{origin,'x-kelsea-request':'1'},data});
      try {
        if(entry)await post('state',{action:'unlog',id:entry});
        for(const [slot,file] of Object.entries(files||{}))await post('media/'+slot,{action:'delete',id:file});
        let r=(await get(auth,'state')).reels[id];
        if(r&&r.revision===revision&&!baseline.reels[id]){
          for(const step of ['recorded','edited','complete'])if(r[step]){
            const res=await post('state',{action:'track',id,step,value:false,revision:r.revision});
            assert.equal(res.status(),200);r=(await res.json()).reel;
          }
          if(r.edit?.title===testTitle)await post('state',{action:'restore',id,revision:r.revision});
        }
        assert.deepEqual(await get(auth,'state'),baseline);
        assert.deepEqual(await get(auth,'files'),fileBaseline);
        await log('clean-after-'+stage);
      }catch{console.error('Check test cleanup')}
    }
    throw error;
  } finally {await browser.close()}
}
runTest().catch(error=>{
  console.error('Verification failed',error.name,error.stack?.split('\n').find(line=>line.includes('at ')&&line.includes('.cjs:'))?.split('.cjs:').pop());
  process.exitCode=1;
});
