// Phase 3 setup: onboarding call calendar, call tags and the booking link custom value.
// Safe to run again: anything that already exists is skipped.
// Usage: node phase3.js   (reads ../13-ghl-speed-to-lead/.env, adds the calendar to ids.json)
const fs = require('fs');
const path = require('path');

const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '13-ghl-speed-to-lead', '.env'), 'utf8')
  .split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const H = { Authorization: `Bearer ${env.GHL_TOKEN}`, Version: '2021-07-28', Accept: 'application/json', 'Content-Type': 'application/json' };
const B = 'https://services.leadconnectorhq.com';
const L = env.GHL_LOCATION_ID;
const idsFile = path.join(__dirname, 'ids.json');
const ids = JSON.parse(fs.readFileSync(idsFile, 'utf8'));

const CAL_NAME = 'ShopBot Onboarding Call';
const TAGS = ['call - booked', 'call - done', 'call - no show'];

async function api(method, url, body) {
  const r = await fetch(B + url, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  return { status: r.status, json: j };
}

(async () => {
  // 1. Calendar. The location timezone is UTC; 06:00-14:00 UTC = 09:00-17:00 Addis Ababa.
  const list = await api('GET', `/calendars/?locationId=${L}`);
  let cal = (list.json.calendars || []).find(c => c.name === CAL_NAME);
  if (cal) console.log('calendar exists ', cal.id);
  else {
    const res = await api('POST', '/calendars/', {
      locationId: L,
      name: CAL_NAME,
      description: 'Free 20-minute call: we set up your ShopBot shop together and add your first products.',
      slug: 'shopbot-onboarding-call',
      calendarType: 'event',
      eventTitle: 'ShopBot setup call: {{contact.name}}',
      eventColor: '#2563eb',
      slotDuration: 20, slotDurationUnit: 'mins',
      slotInterval: 30, slotIntervalUnit: 'mins',
      slotBuffer: 10, slotBufferUnit: 'mins',
      allowBookingAfter: 2, allowBookingAfterUnit: 'hours',
      allowBookingFor: 14, allowBookingForUnit: 'days',
      openHours: [1, 2, 3, 4, 5].map(d => ({ daysOfTheWeek: [d], hours: [{ openHour: 6, openMinute: 0, closeHour: 14, closeMinute: 0 }] })),
      autoConfirm: true, allowReschedule: true, allowCancellation: true,
      isActive: true,
    });
    if (res.status >= 300) { console.log('calendar FAILED', res.status, JSON.stringify(res.json)); return; }
    cal = res.json.calendar;
    console.log('calendar created', cal.id);
  }
  ids.calendar = { id: cal.id, name: CAL_NAME };

  // 2. Tags
  const existing = new Set(((await api('GET', `/locations/${L}/tags`)).json.tags || []).map(t => t.name.toLowerCase()));
  for (const name of TAGS) {
    if (existing.has(name)) { console.log('tag exists     ', name); continue; }
    const r = await api('POST', `/locations/${L}/tags`, { name });
    console.log(r.status < 300 ? 'tag created    ' : `tag FAILED ${r.status}`, name);
  }

  // 3. Custom value with the public booking link
  const link = `https://api.leadconnectorhq.com/widget/booking/${cal.id}`;
  const cvs = (await api('GET', `/locations/${L}/customValues`)).json.customValues || [];
  const cv = cvs.find(v => v.name === 'shopbot_booking_link');
  if (cv) console.log('custom value exists  shopbot_booking_link =', cv.value);
  else {
    const r = await api('POST', `/locations/${L}/customValues`, { name: 'shopbot_booking_link', value: link });
    console.log(r.status < 300 ? 'custom value created' : `custom value FAILED ${r.status}`, 'shopbot_booking_link =', link);
  }

  fs.writeFileSync(idsFile, JSON.stringify(ids, null, 2));
})().catch(e => { console.error(e.message); process.exit(1); });
