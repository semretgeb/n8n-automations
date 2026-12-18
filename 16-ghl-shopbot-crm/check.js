// Show a test contact's tags, custom fields and ShopBot opportunity.
// Usage: node check.js test2@example.com
const fs = require('fs');
const path = require('path');

const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '13-ghl-speed-to-lead', '.env'), 'utf8')
  .split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const ids = require('./ids.json');
const H = { Authorization: `Bearer ${env.GHL_TOKEN}`, Version: '2021-07-28', Accept: 'application/json', 'Content-Type': 'application/json' };
const B = 'https://services.leadconnectorhq.com';
const L = env.GHL_LOCATION_ID;
const email = (process.argv[2] || '').toLowerCase();

(async () => {
  const cf = await (await fetch(`${B}/locations/${L}/customFields?model=contact`, { headers: H })).json();
  const fieldName = Object.fromEntries(cf.customFields.map(f => [f.id, f.name]));
  const s = await (await fetch(`${B}/contacts/search`, { method: 'POST', headers: H, body: JSON.stringify({ locationId: L, pageLimit: 1, filters: [{ field: 'email', operator: 'eq', value: email }] }) })).json();
  const c = (s.contacts || [])[0];
  if (!c) { console.log('No contact with', email); return; }
  console.log(`Contact: ${c.firstNameLowerCase || c.firstName} | ${c.phone} | added ${c.dateAdded}`);
  console.log('Tags:', (c.tags || []).join(', ') || '(none)');
  for (const f of c.customFields || []) console.log(`  ${fieldName[f.id] || f.id} = ${JSON.stringify(f.value)}`);
  const stageName = Object.fromEntries(Object.entries(ids.pipeline.stages).map(([n, id]) => [id, n]));
  const o = await (await fetch(`${B}/opportunities/search?location_id=${L}&contact_id=${c.id}&pipeline_id=${ids.pipeline.id}`, { headers: H })).json();
  const opps = o.opportunities || [];
  if (!opps.length) console.log('Opportunity: (none in ShopBot Shops)');
  for (const op of opps) console.log(`Opportunity: "${op.name}" | stage ${stageName[op.pipelineStageId] || op.pipelineStageId} | status ${op.status} | updated ${op.updatedAt}`);
})().catch(e => { console.error(e.message); process.exit(1); });
