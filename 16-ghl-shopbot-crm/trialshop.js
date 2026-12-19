// Create a test shop on a free trial (contact + opportunity in First Product Added), for testing the trial workflows.
// Usage: node trialshop.js <n> "<Shop name>" [trialDaysLeft=3]   -> contact test<n>@example.com
const fs = require('fs');
const path = require('path');
const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '13-ghl-speed-to-lead', '.env'), 'utf8')
  .split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const ids = require('./ids.json');
const H = { Authorization: `Bearer ${env.GHL_TOKEN}`, Version: '2021-07-28', Accept: 'application/json', 'Content-Type': 'application/json' };
const B = 'https://services.leadconnectorhq.com';
const L = env.GHL_LOCATION_ID;
const [n, shop, left = '3'] = process.argv.slice(2);
const words = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
const day = d => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const f = name => ids.fields[name].id;
(async () => {
  const r = await fetch(`${B}/contacts/upsert`, { method: 'POST', headers: H, body: JSON.stringify({
    locationId: L, firstName: 'Test', lastName: words[n] || n, email: `test${n}@example.com`, phone: `+1202555${String(100 + Number(n)).padStart(4, '0')}`,
    tags: ['shopbot'], source: 'Test',
    customFields: [
      { id: f('Shop Name'), value: shop }, { id: f('Plan'), value: 'Free trial' }, { id: f('Product Count'), value: 4 },
      { id: f('Signup Date'), value: day(Number(left) - 21) }, { id: f('Trial End Date'), value: day(Number(left)) },
      { id: f('Preferred Language'), value: 'English' }, { id: f('Lead Source'), value: 'TikTok' },
    ] }) });
  const c = (await r.json()).contact;
  console.log(r.status, 'contact', c.id, `test${n}@example.com`, 'trial ends', day(Number(left)));
  const o = await fetch(`${B}/opportunities/upsert`, { method: 'POST', headers: H, body: JSON.stringify({
    locationId: L, contactId: c.id, pipelineId: ids.pipeline.id, pipelineStageId: ids.pipeline.stages['First Product Added'], name: shop, status: 'open' }) });
  const oj = await o.json();
  console.log(o.status, 'opportunity', o.status < 300 ? (oj.opportunity || oj).id : JSON.stringify(oj));
})().catch(e => { console.error(e.message); process.exit(1); });
