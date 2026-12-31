const fs=require('fs'),path=require('path');const{chromium}=require('playwright');
(async()=>{const b=await chromium.launch(),p=await b.newPage({deviceScaleFactor:2});const out=process.argv[2];fs.mkdirSync(out,{recursive:true});
for(const n of ['small','medium','large','extraLarge','extraWide','extraWide','extraWide','extraWide','small-dark','large-dark'].filter(n=>fs.existsSync(n+'.svg'))){const s=fs.readFileSync(n+'.svg','utf8');await p.setContent('<body style="margin:0;background:#888">'+s);const el=await p.$('svg');const bb=await el.boundingBox();await p.setViewportSize({width:Math.ceil(bb.width),height:Math.ceil(bb.height)});await el.screenshot({path:path.join(out,n+'.png')})}
await b.close()})();
