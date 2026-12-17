const {launch,zero}=require('./gate.cjs');
const assert=require('node:assert/strict');
(async()=>{
 const origin='https://eaglevision.digital';
 const b=await launch();
 try{
   const {page,context}=await zero(b,origin,process.env.BRAND_HUB_ACCESS_CODE,390,false);
   const sizes=await page.evaluate(async()=>{
     const info={};
     for(const [key,path] of Object.entries({renew:'renew-u/assets/renew-u-cycle-app-icon.webp',ev:'eagle-vision-digital/assets/eagle-vision-icon.png'})){
       const i=new Image();
       i.src='/brand-hub/'+path;await i.decode();
       const c=document.createElement('canvas');
       c.width=c.height=200;
       const ctx=c.getContext('2d');
       ctx.drawImage(i,0,0,200,200);
       const pix=ctx.getImageData(0,0,200,200).data;
       const bounds=[];
       for(let x=0;x<100;x++){
         const off=(100*200+x)*4;
         const [r,g,b]=pix.slice(off,off+3);
         if(r>170&&g>108&&b<161&&r>g+8)bounds.push(x);
       }
       info[key]={w:i.naturalWidth,h:i.naturalHeight,ring:bounds.at(0),color:[...ctx.getImageData((bounds.at(0)||30)+6,100,1,1).data].slice(0,3)};
     }
     return info;
   });
   await page.getByRole('button',{name:'Sign out'}).click();
   await page.getByRole('heading',{name:'Unlock Brand Hub'}).waitFor();
   const {renew:r,ev:e}=sizes;
   const type=e.w===1320?'original':e.w===1020?'site':'other';
   const bg=r.color.map(x=>x.toString(16).padStart(2,'0')).join('');
   const check='layout-'+(r.w===r.h?'square':'rect')+'-ring-'+r.ring+'-blue-'+bg+'-ev-'+type;
   assert.equal((await context.request.get(origin+'/brand-hub/kelsea/state?check='+check)).status(),401);
 }finally{await b.close()}
})().catch(e=>{console.error(e.name); process.exitCode=1});
