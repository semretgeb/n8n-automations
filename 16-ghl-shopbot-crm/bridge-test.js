// Checks bridge-logic.js without touching GHL: a first run, a quiet run, and each kind of change.
// Usage: node bridge-test.js [feed.json]   (without a file it uses a small made-up feed)
const assert = require('assert');
const { plan } = require('./bridge-logic');
const ids = { locationId: 'LOC', pipelineId: 'PIPE',
  stages: { 'Shop Created': 'S1', 'First Product Added': 'S2', 'First Order': 'S3', Paying: 'S4' },
  fields: new Proxy({}, { get: (_, k) => `F:${String(k)}` }) };
const shop = (id, o = {}) => ({ id, signup_date: '2026-12-01', stage: 'Shop Created', products: 0, orders: 0, plan: 'flat',
  subscription: 'trial', trial_end_date: '2026-12-22', paid_until: null, referred_by: null, last_active_date: '2026-12-20', ...o });
const feedOf = shops => ({ generated_at: 'now', shops });

// First run: every real shop is synced, test shops (<=18) skipped, state tags for ending/expired/paid
let r = plan(feedOf([shop(5), shop(20), shop(21, { subscription: 'trial_ending' }), shop(22, { subscription: 'paid', stage: 'Paying' })]), {}, ids);
assert.deepStrictEqual(r.items.map(i => i.shopId), [20, 21, 22]);
assert.deepStrictEqual(r.items.map(i => i.tags), [['shopbot'], ['shopbot', 'trial - ending'], ['shopbot', 'plan - paid']]);
assert.deepStrictEqual(r.items.map(i => i.stageId), ['S1', 'S1', null]); // Paying is left to the workflow
assert(r.items.every(i => !i.isNew && !i.contact.tags));                   // tags never go in the upsert body
const snap = r.snapshot;

// Quiet run: nothing changed, nothing to do
assert.strictEqual(plan(feedOf([shop(20), shop(21, { subscription: 'trial_ending' }), shop(22, { subscription: 'paid', stage: 'Paying' })]), snap, ids).items.length, 0);

// Changes: 20 adds products (moves forward, reopened), 21 expires, a referred shop 23 appears, then pays
r = plan(feedOf([shop(20, { stage: 'First Product Added', products: 3 }), shop(21, { subscription: 'expired' }),
  shop(22, { subscription: 'paid', stage: 'Paying' }), shop(23, { referred_by: 20 })]), snap, ids);
const by = Object.fromEntries(r.items.map(i => [i.shopId, i]));
assert(by[20].stageId === 'S2' && by[20].reopen && by[20].tags.length === 0);
assert.deepStrictEqual(by[21].tags, ['trial - expired']);
assert(by[23].isNew && by[23].tags[0] === 'shopbot' && by[23].stageId === 'S1');
assert(by[23].contact.customFields.some(f => f.id === 'F:Lead Source'));
assert(by[23].contact.customFields.some(f => f.id === 'F:Shop Name' && f.field_value === 'Shop 023'));
assert(!by[22]);
r = plan(feedOf([shop(20, { stage: 'First Product Added', products: 3 }), shop(21, { subscription: 'expired' }),
  shop(22, { subscription: 'paid', stage: 'Paying' }), shop(23, { referred_by: 20, subscription: 'paid', stage: 'Paying' })]), r.snapshot, ids);
const by2 = Object.fromEntries(r.items.map(i => [i.shopId, i]));
assert.deepStrictEqual(by2[23].tags, ['plan - paid']);
assert.deepStrictEqual(by2[20].tags, ['referral - rewarded']);   // the inviter gets the reward tag
assert.strictEqual(by2[20].contact.email, 'shop020@example.com');

// Backwards (products deleted) never moves the stage back
r = plan(feedOf([shop(20, { stage: 'Shop Created', products: 1 })]), { shops: { 20: { ...snap.shops[20], stage: 'First Product Added' } } }, ids);
assert.strictEqual(r.items[0].stageId, null);
console.log('bridge-logic: all checks passed');

// Optional: what a first run would do with a real feed
if (process.argv[2]) {
  const feed = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8'));
  const first = plan(feed, {}, ids);
  const tags = {}; for (const i of first.items) for (const t of i.tags) tags[t] = (tags[t] || 0) + 1;
  console.log('first run on the real feed:', first.items.length, 'contacts,', first.items.filter(i => i.stageId).length, 'stage sets, tags', tags);
}
