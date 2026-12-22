// Phase 6 setup: reviews and referrals. Adds the feedback and referral fields and tags, and (once the
// "ShopBot Feedback" form exists) the custom value with its link. Safe to run again.
// Usage: node phase6.js   (reads ../13-ghl-speed-to-lead/.env, adds fields and tags to ids.json)
const fs = require('fs');
const path = require('path');

const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '13-ghl-speed-to-lead', '.env'), 'utf8')
  .split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const H = { Authorization: `Bearer ${env.GHL_TOKEN}`, Version: '2021-07-28', Accept: 'application/json', 'Content-Type': 'application/json' };
const B = 'https://services.leadconnectorhq.com';
const L = env.GHL_LOCATION_ID;
const idsFile = path.join(__dirname, 'ids.json');
const ids = JSON.parse(fs.readFileSync(idsFile, 'utf8'));

const FIELDS = [
  { name: 'ShopBot Rating', dataType: 'SINGLE_OPTIONS', options: ['5 - Love it', '4 - Good', '3 - OK', '2 - Not great', '1 - Bad'] },
  { name: 'Feedback', dataType: 'LARGE_TEXT' },
  { name: 'Share Permission', dataType: 'CHECKBOX', options: ['You can share my comment with my shop name'] },
  { name: 'Referred By', dataType: 'TEXT' },
];
const TAGS = ['review - asked', 'review - happy', 'review - unhappy', 'referral - joined', 'referral - rewarded'];
const FORM_NAME = 'ShopBot Feedback';

async function api(method, url, body) {
  const r = await fetch(B + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, json: j };
}

(async () => {
  const fl = await api('GET', `/locations/${L}/customFields?model=contact`);
  const byName = Object.fromEntries((fl.json.customFields || []).map(f => [f.name, f]));
  for (const f of FIELDS) {
    let cf = byName[f.name];
    if (cf) console.log('field exists        ', f.name, cf.fieldKey);
    else {
      const r = await api('POST', `/locations/${L}/customFields`, { ...f, model: 'contact' });
      if (r.status >= 300) { console.log('field FAILED', f.name, r.status, JSON.stringify(r.json).slice(0, 200)); continue; }
      cf = r.json.customField || r.json;
      console.log('field created       ', f.name, cf.fieldKey);
    }
    ids.fields[f.name] = { id: cf.id, key: cf.fieldKey };
  }

  const tagByName = Object.fromEntries(((await api('GET', `/locations/${L}/tags`)).json.tags || []).map(t => [t.name.toLowerCase(), t]));
  for (const name of TAGS) {
    if (tagByName[name]) { ids.tags[name] = tagByName[name].id; console.log('tag exists          ', name); continue; }
    const r = await api('POST', `/locations/${L}/tags`, { name });
    if (r.status >= 300) { console.log('tag FAILED', name, r.status); continue; }
    ids.tags[name] = (r.json.tag || r.json).id;
    console.log('tag created         ', name);
  }

  // Feedback form link, once the form has been built in the UI
  const form = ((await api('GET', `/forms/?locationId=${L}&limit=50`)).json.forms || []).find(f => f.name === FORM_NAME);
  if (!form) console.log(`form "${FORM_NAME}" not found yet: build it in the UI, then run this again`);
  else {
    const link = `https://api.leadconnectorhq.com/widget/form/${form.id}`;
    ids.feedbackForm = { id: form.id, name: FORM_NAME };
    const cv = ((await api('GET', `/locations/${L}/customValues`)).json.customValues || []).find(v => v.name === 'shopbot_feedback_link');
    if (cv) console.log('custom value exists  shopbot_feedback_link =', cv.value);
    else {
      const r = await api('POST', `/locations/${L}/customValues`, { name: 'shopbot_feedback_link', value: link });
      console.log(r.status < 300 ? 'custom value created' : `custom value FAILED ${r.status}`, 'shopbot_feedback_link =', link);
    }
  }

  fs.writeFileSync(idsFile, JSON.stringify(ids, null, 2));
})().catch(e => { console.error(e.message); process.exit(1); });
