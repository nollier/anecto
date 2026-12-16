const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const pg=await b.newPage({viewport:{width:1080,height:1920}});
await pg.goto('file://'+process.cwd()+'/index.html');await pg.waitForTimeout(500);
const S=+(process.env.SCALE||1),OUT=process.env.OUT||'frames';const N=Math.round(21/S*30);for(let i=0;i<N;i++){await pg.evaluate(t=>render(t),i/30*S);await pg.screenshot({path:`${OUT}/f${String(i).padStart(4,'0')}.jpg`,type:'jpeg',quality:95});}
await b.close()})();
