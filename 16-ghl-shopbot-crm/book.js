// Book a test onboarding call for a contact, N minutes from now (default 70).
// Usage: node book.js test6@example.com [minutes]
const fs = require('fs');
const path = require('path');
const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '13-ghl-speed-to-lead', '.env'), 'utf8')
  .split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const ids = require('./ids.json');
const H = { Authorization: `Bearer ${env.GHL_TOKEN}`, Version: '2021-04-15', Accept: 'application/json', 'Content-Type': 'application/json' };
const B = 'https://services.leadconnectorhq.com';
const L = env.GHL_LOCATION_ID;
const [email, mins = '70'] = process.argv.slice(2);
(async () => {
  const s = await (await fetch(`${B}/contacts/search`, { method: 'POST', headers: { ...H, Version: '2021-07-28' }, body: JSON.stringify({ locationId: L, pageLimit: 1, filters: [{ field: 'email', operator: 'eq', value: email.toLowerCase() }] }) })).json();
  const c = (s.contacts || [])[0];
  if (!c) { console.log('No contact with', email); return; }
  const start = new Date(Math.ceil((Date.now() + mins * 60000) / 300000) * 300000);
  const end = new Date(start.getTime() + 20 * 60000);
  const r = await fetch(`${B}/calendars/events/appointments`, { method: 'POST', headers: H, body: JSON.stringify({
    calendarId: ids.calendar.id, locationId: L, contactId: c.id, startTime: start.toISOString(), endTime: end.toISOString(),
    title: 'ShopBot setup call (test)', appointmentStatus: 'confirmed', ignoreFreeSlotValidation: true, toNotify: true }) });
  const j = await r.json();
  console.log(r.status, r.status < 300 ? `booked ${j.id} for ${start.toISOString()} UTC` : JSON.stringify(j));
})().catch(e => { console.error(e.message); process.exit(1); });
