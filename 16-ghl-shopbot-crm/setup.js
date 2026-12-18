// Phase 1 setup for the ShopBot CRM in GoHighLevel.
// Creates custom fields, tags and (if the API allows) the pipeline.
// Safe to run again: anything that already exists is skipped.
// Usage: node setup.js   (reads ../13-ghl-speed-to-lead/.env, writes ids.json)
const fs = require('fs');
const path = require('path');

const envFile = fs.readFileSync(path.join(__dirname, '..', '13-ghl-speed-to-lead', '.env'), 'utf8');
const env = Object.fromEntries(envFile.split(/\r?\n/).filter(l => l.includes('=')).map(l => {
  const i = l.indexOf('=');
  return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^"|"$/g, '')];
}));
const TOKEN = env.GHL_TOKEN;
const LOC = env.GHL_LOCATION_ID;
const BASE = 'https://services.leadconnectorhq.com';
const headers = { Authorization: `Bearer ${TOKEN}`, Version: '2021-07-28', Accept: 'application/json', 'Content-Type': 'application/json' };

async function api(method, url, body) {
  const res = await fetch(BASE + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json };
}

const FIELDS = [
  { name: 'Shop Name', dataType: 'TEXT' },
  { name: 'Shop Category', dataType: 'SINGLE_OPTIONS', options: ['Clothing & Shoes', 'Electronics', 'Beauty & Cosmetics', 'Food & Groceries', 'Home & Furniture', 'Other'] },
  { name: 'Telegram Username', dataType: 'TEXT' },
  { name: 'ShopBot Shop ID', dataType: 'NUMERICAL' },
  { name: 'Product Count', dataType: 'NUMERICAL' },
  { name: 'Order Count', dataType: 'NUMERICAL' },
  { name: 'Plan', dataType: 'SINGLE_OPTIONS', options: ['Free trial', 'Monthly', 'Expired'] },
  { name: 'Signup Date', dataType: 'DATE' },
  { name: 'Last Active Date', dataType: 'DATE' },
  { name: 'Preferred Language', dataType: 'SINGLE_OPTIONS', options: ['Amharic', 'English'] },
  { name: 'Lead Source', dataType: 'SINGLE_OPTIONS', options: ['Landing page', 'TikTok', 'Telegram', 'Referral', 'Import'] },
  { name: 'Message Consent', dataType: 'CHECKBOX', options: ['I agree to receive messages from ShopBot about setting up my shop. Reply STOP anytime to opt out.'] },
];

const TAGS = [
  'shopbot',
  'segment - no products', 'segment - no orders', 'segment - active', 'segment - expired',
  'nurture - onboarding', 'nurture - reactivation', 'replied', 'do not contact', 'reactivation - no response',
];

const PIPELINE = {
  name: 'ShopBot Shops',
  stages: ['New Sign-up', 'Shop Created', 'First Product Added', 'First Order', 'Paying', 'Churned'],
};

(async () => {
  const ids = { fields: {}, tags: {}, pipeline: null };

  // Custom fields
  const existing = await api('GET', `/locations/${LOC}/customFields?model=contact`);
  if (existing.status !== 200) throw new Error('Cannot read custom fields: ' + existing.status + ' ' + JSON.stringify(existing.json).slice(0, 300));
  const byName = Object.fromEntries((existing.json.customFields || []).map(f => [f.name, f]));
  for (const f of FIELDS) {
    if (byName[f.name]) { ids.fields[f.name] = { id: byName[f.name].id, key: byName[f.name].fieldKey }; console.log('field exists  ', f.name); continue; }
    const r = await api('POST', `/locations/${LOC}/customFields`, { ...f, model: 'contact' });
    if (r.status >= 300) { console.log('field FAILED  ', f.name, r.status, JSON.stringify(r.json).slice(0, 200)); continue; }
    const cf = r.json.customField || r.json;
    ids.fields[f.name] = { id: cf.id, key: cf.fieldKey };
    console.log('field created ', f.name, cf.fieldKey);
  }

  // Tags
  const tagRes = await api('GET', `/locations/${LOC}/tags`);
  const tagByName = Object.fromEntries(((tagRes.json && tagRes.json.tags) || []).map(t => [t.name.toLowerCase(), t]));
  for (const t of TAGS) {
    if (tagByName[t]) { ids.tags[t] = tagByName[t].id; console.log('tag exists    ', t); continue; }
    const r = await api('POST', `/locations/${LOC}/tags`, { name: t });
    if (r.status >= 300) { console.log('tag FAILED    ', t, r.status, JSON.stringify(r.json).slice(0, 200)); continue; }
    ids.tags[t] = (r.json.tag || r.json).id;
    console.log('tag created   ', t);
  }

  // Pipeline (the API may not allow creating pipelines; then it is done by hand)
  const pl = await api('GET', `/opportunities/pipelines?locationId=${LOC}`);
  const found = (pl.json.pipelines || []).find(p => p.name === PIPELINE.name);
  if (found) {
    ids.pipeline = { id: found.id, stages: Object.fromEntries(found.stages.map(s => [s.name, s.id])) };
    console.log('pipeline exists', PIPELINE.name);
  } else {
    const r = await api('POST', `/opportunities/pipelines`, {
      locationId: LOC, name: PIPELINE.name,
      stages: PIPELINE.stages.map((name, position) => ({ name, position })),
    });
    if (r.status >= 300) console.log('pipeline NOT created by API:', r.status, JSON.stringify(r.json).slice(0, 200));
    else {
      const p = r.json.pipeline || r.json;
      ids.pipeline = { id: p.id, stages: Object.fromEntries((p.stages || []).map(s => [s.name, s.id])) };
      console.log('pipeline created', PIPELINE.name);
    }
  }

  fs.writeFileSync(path.join(__dirname, 'ids.json'), JSON.stringify(ids, null, 2));
  console.log('\nSaved ids.json');
})().catch(e => { console.error(e.message); process.exit(1); });
