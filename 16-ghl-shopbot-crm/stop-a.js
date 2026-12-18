// Emergency cleanup: imported contacts were enrolled in "ShopBot – New Sign-up".
// Removes them from that workflow, removes the onboarding tag, resets Lead Source to Import.
const fs=require('fs');const path=require('path');
const env=Object.fromEntries(fs.readFileSync(path.join(__dirname,'..','13-ghl-speed-to-lead','.env'),'utf8').split(/\r?\n/).filter(l=>l.includes('=')).map(l=>{const i=l.indexOf('=');return [l.slice(0,i).trim(),l.slice(i+1).trim()]}));
const ids=require('./ids.json');const H={Authorization:'Bearer '+env.GHL_TOKEN,Version:'2021-07-28',Accept:'application/json','Content-Type':'application/json'};const B='https://services.leadconnectorhq.com';const L=env.GHL_LOCATION_ID;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
const wf=(await (await fetch(B+'/workflows/?locationId='+L,{headers:H})).json()).workflows;
console.log('workflows:',wf.map(w=>w.name+' ['+w.status+']').join(' | '));
const A=wf.find(w=>/shopbot.*sign/i.test(w.name)) || wf.find(w=>/^New Workflow/i.test(w.name));
if(!A){console.log('workflow A not found');return}
console.log('A =',A.name);
const leadSrc=ids.fields['Lead Source'].id;
let n=0,errs=0,searchAfter=null;
for(;;){
  const body={locationId:L,pageLimit:100,filters:[{field:'tags',operator:'contains',value:'import - 2026-12-17'}],sort:[{field:'dateAdded',direction:'asc'}]};
  if(searchAfter) body.searchAfter=searchAfter;
  const r=await (await fetch(B+'/contacts/search',{method:'POST',headers:H,body:JSON.stringify(body)})).json();
  const cs=r.contacts||[]; if(!cs.length)break;
  for(const c of cs){
    const d=await fetch(B+'/contacts/'+c.id+'/workflow/'+A.id,{method:'DELETE',headers:H});
    const t=await fetch(B+'/contacts/'+c.id+'/tags',{method:'DELETE',headers:H,body:JSON.stringify({tags:['nurture - onboarding','nurture - reactivation']})});
    const u=await fetch(B+'/contacts/'+c.id,{method:'PUT',headers:H,body:JSON.stringify({customFields:[{id:leadSrc,field_value:'Import'}]})});
    if(d.status>=300&&d.status!==404||t.status>=300||u.status>=300){errs++; if(errs<4)console.log('err',d.status,t.status,u.status,(await d.text()).slice(0,120))}
    n++; if(n%50===0)console.log('done',n);
    await sleep(120);
  }
  searchAfter=cs[cs.length-1].searchAfter; if(!searchAfter||cs.length<100)break;
}
console.log('processed',n,'errors',errs);
})();
