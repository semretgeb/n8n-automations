// Add (or remove with --remove) a tag on a contact found by email.
// Usage: node tag.js shop325@example.com "nurture - reactivation" [--remove]
const fs = require('fs');
const path = require('path');
const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '13-ghl-speed-to-lead', '.env'), 'utf8')
  .split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const H = { Authorization: `Bearer ${env.GHL_TOKEN}`, Version: '2021-07-28', Accept: 'application/json', 'Content-Type': 'application/json' };
const B = 'https://services.leadconnectorhq.com';
const L = env.GHL_LOCATION_ID;
const [email, tag, flag] = process.argv.slice(2);
(async () => {
  const s = await (await fetch(`${B}/contacts/search`, { method: 'POST', headers: H, body: JSON.stringify({ locationId: L, pageLimit: 1, filters: [{ field: 'email', operator: 'eq', value: email.toLowerCase() }] }) })).json();
  const c = (s.contacts || [])[0];
  if (!c) { console.log('No contact with', email); return; }
  const r = await fetch(`${B}/contacts/${c.id}/tags`, { method: flag === '--remove' ? 'DELETE' : 'POST', headers: H, body: JSON.stringify({ tags: [tag] }) });
  console.log(email, flag === '--remove' ? 'remove' : 'add', JSON.stringify(tag), '->', r.status);
})().catch(e => { console.error(e.message); process.exit(1); });
