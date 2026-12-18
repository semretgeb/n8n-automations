// Turns a ShopBot shops export into a pseudonymized CSV for GoHighLevel import.
// Keeps the real Shop ID, group, product count and sign-up date.
// Replaces shop name, owner name and phone; no personal data is written.
// Test shops (ID <= 18) are left out.
// Usage: node make-import.js "<path to shopbot-shops-YYYY-MM-DD.csv>"
const fs = require('fs');
const path = require('path');

function parse(t) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.length > 1);
}

const GROUPS = {
  'No products yet':    { tag: 'segment - no products', stage: 'Shop Created',        plan: 'Free trial' },
  'Products no orders': { tag: 'segment - no orders',   stage: 'First Product Added', plan: 'Free trial' },
  'Selling':            { tag: 'segment - active',      stage: 'First Order',         plan: 'Free trial' },
  'Paying':             { tag: 'segment - active',      stage: 'Paying',              plan: 'Monthly' },
};

const [header, ...rows] = parse(fs.readFileSync(process.argv[2], 'utf8').replace(/^\uFEFF/, ''));
const ix = Object.fromEntries(header.map((c, i) => [c, i]));
const out = [['First Name', 'Last Name', 'Email', 'Shop Name', 'ShopBot Shop ID', 'Product Count', 'Signup Date', 'Plan', 'Lead Source', 'Tags', 'Pipeline', 'Pipeline Stage', 'Opportunity Name', 'Opportunity Status']];
const counts = {};
for (const r of rows) {
  const id = +r[ix['Shop ID']];
  if (id <= 18) continue;
  const g = GROUPS[r[ix.Group]];
  if (!g) { console.warn('Unknown group, skipped:', r[ix.Group]); continue; }
  const n = String(id).padStart(3, '0');
  counts[r[ix.Group]] = (counts[r[ix.Group]] || 0) + 1;
  out.push([`Owner ${n}`, 'ShopBot', `shop${n}@example.com`, `Shop ${n}`, id, r[ix.Products] || 0,
    r[ix['Signed up']], g.plan, 'Import', `shopbot,${g.tag}`, 'ShopBot Shops', g.stage, `Shop ${n}`, 'open']);
}
const esc = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
const file = path.join(__dirname, 'ghl-import.csv');
fs.writeFileSync(file, out.map(r => r.map(esc).join(',')).join('\n') + '\n');
console.log('Wrote', file, '-', out.length - 1, 'shops', JSON.stringify(counts));
