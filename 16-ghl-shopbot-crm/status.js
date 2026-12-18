// Set an appointment's status (noshow, showed, confirmed, cancelled) to test the call-outcome workflows.
// Usage: node status.js <appointmentId> noshow
const fs = require('fs');
const path = require('path');
const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '13-ghl-speed-to-lead', '.env'), 'utf8')
  .split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const H = { Authorization: `Bearer ${env.GHL_TOKEN}`, Version: '2021-04-15', Accept: 'application/json', 'Content-Type': 'application/json' };
const [id, status] = process.argv.slice(2);
(async () => {
  const r = await fetch(`https://services.leadconnectorhq.com/calendars/events/appointments/${id}`, { method: 'PUT', headers: H,
    body: JSON.stringify({ appointmentStatus: status, ignoreFreeSlotValidation: true }) });
  const j = await r.json();
  console.log(r.status, r.status < 300 ? `${id} is now ${j.appointmentStatus || status}` : JSON.stringify(j));
})().catch(e => { console.error(e.message); process.exit(1); });
