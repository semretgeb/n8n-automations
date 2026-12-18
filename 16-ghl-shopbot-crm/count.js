// Count contacts per ShopBot tag and opportunities per stage.
const fs=require('fs');const path=require('path');
const env=Object.fromEntries(fs.readFileSync(path.join(__dirname,'..','13-ghl-speed-to-lead','.env'),'utf8').split(/\r?\n/).filter(l=>l.includes('=')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i).trim(),l.slice(i+1).trim()]}));
const ids=require('./ids.json');const H={Authorization:'Bearer '+env.GHL_TOKEN,Version:'2021-07-28',Accept:'application/json','Content-Type':'application/json'};const B='https://services.leadconnectorhq.com';const L=env.GHL_LOCATION_ID;
(async()=>{
const out={};
for(const t of ['import - 2026-12-17','segment - no products','segment - no orders','segment - active']){const r=await (await fetch(B+'/contacts/search',{method:'POST',headers:H,body:JSON.stringify({locationId:L,pageLimit:1,filters:[{field:'tags',operator:'contains',value:t}]})})).json();out[t]=r.total}
const byStage={};let page=1,total=0;
for(;;){const r=await (await fetch(B+'/opportunities/search?location_id='+L+'&pipeline_id='+ids.pipeline.id+'&limit=100&page='+page,{headers:H})).json();const os=r.opportunities||[];os.forEach(o=>{const n=Object.keys(ids.pipeline.stages).find(k=>ids.pipeline.stages[k]===o.pipelineStageId);byStage[n]=(byStage[n]||0)+1});total+=os.length;if(os.length<100||page>5)break;page++;}
console.log(JSON.stringify(out),'| opps',total,JSON.stringify(byStage));
})();
