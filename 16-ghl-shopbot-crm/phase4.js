// Phase 4 setup: trial -> paid. Adds the Trial End Date field, the trial/plan tags and the price custom value.
// Safe to run again: anything that already exists is skipped.
// Usage: node phase4.js   (reads ../13-ghl-speed-to-lead/.env, adds the field and tags to ids.json)
const fs = require('fs');
const path = require('path');

const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '13-ghl-speed-to-lead', '.env'), 'utf8')
  .split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const H = { Authorization: `Bearer ${env.GHL_TOKEN}`, Version: '2021-07-28', Accept: 'application/json', 'Content-Type': 'application/json' };
const B = 'https://services.leadconnectorhq.com';
const L = env.GHL_LOCATION_ID;
const idsFile = path.join(__dirname, 'ids.json');
const ids = JSON.parse(fs.readFileSync(idsFile, 'utf8'));

const FIELDS = [{ name: 'Trial End Date', dataType: 'DATE' }];
// ShopBot (through the n8n bridge in phase 7) adds these tags when the event happens in the bot.
const TAGS = ['trial - ending', 'trial - expired', 'plan - paid'];
const VALUES = { shopbot_price: '500 ETB a month' };

async function api(method, url, body) {
  const r = await fetch(B + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, json: j };
}

(async () => {
  ids.fields = ids.fields || {}; ids.tags = ids.tags || {};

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

  const cvs = (await api('GET', `/locations/${L}/customValues`)).json.customValues || [];
  for (const [name, value] of Object.entries(VALUES)) {
    const cv = cvs.find(v => v.name === name);
    if (cv) { console.log('custom value exists ', name, '=', cv.value); continue; }
    const r = await api('POST', `/locations/${L}/customValues`, { name, value });
    console.log(r.status < 300 ? 'custom value created' : `custom value FAILED ${r.status}`, name, '=', value);
  }

  fs.writeFileSync(idsFile, JSON.stringify(ids, null, 2));
})().catch(e => { console.error(e.message); process.exit(1); });
