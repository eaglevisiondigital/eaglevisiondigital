// One-time cleanup for the rate-limited initial preview. Refuse to remove
// anything except this exact test combination on this specific preview.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
module.exports=async function cleanup(p) {
  const origin='https://deploy-preview-9--eaglevisiondigital.netlify.app';
  assert.equal(new URL(p.url()).origin,origin);
  const base=origin+'/brand-hub/kelsea/';
  const state=await (await p.request.get(base+'state')).json();
  const files=await (await p.request.get(base+'files')).json();
  const id='boss-1';
  if(!state.reels[id]&&!files[id]&&!files.photo&&!state.hours.length)return;
  let reel=state.reels[id];
  const run=/^QA ([0-9a-f]{8})$/.exec(reel.edit.title)[1];
  assert.equal(reel.edit.script,'Script '+run+'\n[CUTAWAY: QA '+run+']');
  assert(reel.recorded&&reel.complete&&reel.edited);
  assert.equal(state.hours.length,1);
  const [entry]=state.hours;
  assert(entry.hours===1&&entry.date==='2026-12-16'&&entry.brand==='eagle');
  assert.equal(files[id].name,'roundtrip.webm');
  const video=await (await p.request.get(base+'media/'+id)).body();
  assert(video.equals(fs.readFileSync(path.join(__dirname,'fixtures','roundtrip.webm'))));
  const img=fs.readFileSync(path.join(__dirname,'fixtures','roundtrip-change.png'));
  const jpeg=await p.evaluate(async bytes=>{
    const image=await createImageBitmap(new Blob([new Uint8Array(bytes)],{type:'image/png'}));
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=96;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,96,96);
    ctx.drawImage(image,(image.width-96)/2,(image.height-96)/2,96,96,0,0,96,96);
    return canvas.toDataURL('image/jpeg',.9).split(',')[1];
  },[...img]);
  assert((await (await p.request.get(base+'media/photo')).body()).equals(Buffer.from(jpeg,'base64')));
  async function post(route,data) {
    const r=await p.request.post(base+route,{headers:{origin,'x-kelsea-request':'1'},data});
    assert.equal(r.status(),200);
    return r.json();
  }
  for(const slot of ['photo',id])await post('media/'+slot,{action:'delete',id:files[slot].id});
  await post('state',{action:'unlog',id:entry.id});
  for(const step of ['recorded','edited','complete'])reel=(await post('state',{action:'track',id,step,value:false,revision:reel.revision})).reel;
  await post('state',{action:'restore',id,revision:reel.revision});
  assert.deepEqual(await (await p.request.get(base+'state')).json(),{reels:{},hours:[]});
  assert.deepEqual(await (await p.request.get(base+'files')).json(),{});
}
