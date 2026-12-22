// ShopBot -> GoHighLevel bridge logic: compares the ShopBot CRM feed with the last run and lists what to change in GHL.
// Pure function, no network: used by the n8n Code node (gen-bridge.js pastes it in) and by bridge-test.js.
//
// plan(feed, snapshot, ids) -> { items, snapshot }
//   feed      the JSON from GET /crm/shops
//   snapshot  what the last run saw, { shops: { [id]: {...} } }, or {} on the first run
//   ids       GHL ids: { locationId, pipelineId, stages: {name: id}, fields: {name: id} }
// Each item is one contact to upsert, with tags to add and remove and an optional pipeline stage to set.
// ShopBot's plan ("pay when you sell"): 10-day trial, then 5 free orders a month; one more and ETB 500 is due within
// 7 days; not paid = paused. A shop can go free -> payment_due -> paid -> free every month, so each state tag is
// added when the state starts and removed when it ends, and the GHL workflows start again each time.

function plan(feed, snapshot, ids) {
  const STAGES = ['New Sign-up', 'Shop Created', 'First Product Added', 'First Order', 'Paying', 'Churned'];
  const TEST_SHOPS_UP_TO = 18; // ShopBot shop ids 1-18 are the owner's test shops
  const PLAN = { trial: 'Free trial', trial_ending: 'Free trial', free: 'Free orders', payment_due: 'Payment due',
                 paid: 'Monthly', expired: 'Expired', lapsed: 'Expired' };
  const STATE_TAG = { trial_ending: 'trial - ending', payment_due: 'payment - due', expired: 'payment - missed',
                      lapsed: 'payment - missed', paid: 'plan - paid' };
  const first = !snapshot || !snapshot.shops;
  const before = first ? {} : snapshot.shops;
  const pad = id => String(id).padStart(3, '0');
  const email = id => `shop${pad(id)}@example.com`;
  const date = d => (d ? `${d}T00:00:00.000Z` : undefined);
  const items = [];
  const extraTags = {}; // referral rewards, keyed by the inviting shop's id
  const after = {};

  for (const s of feed.shops) {
    if (s.id <= TEST_SHOPS_UP_TO) continue;
    const now = { stage: s.stage, sub: s.subscription, products: s.products, orders: s.orders, plan: s.plan,
                  last: s.last_active_date, trialEnd: s.trial_end_date, paidUntil: s.paid_until,
                  freeUsed: s.free_orders_used, payDue: s.pay_due_date };
    after[s.id] = now;
    const prev = before[s.id];
    const isNew = !first && !prev;
    const changed = !prev || Object.keys(now).some(k => now[k] !== prev[k]);
    if (!changed) continue;

    // "shopbot" goes through the add-tags call (upsert could replace existing tags): first run and new shops only
    const tags = prev ? [] : ['shopbot'];
    const removeTags = [];
    const newTag = STATE_TAG[now.sub];
    const oldTag = prev && STATE_TAG[prev.sub];
    if ((!prev || prev.sub !== now.sub) && newTag !== oldTag) {
      if (newTag) tags.push(newTag);
      if (oldTag) removeTags.push(oldTag);
    }
    // The inviter's reward: when a shop they referred pays for the first time (seen happening, not on the first run).
    if (prev && !prev.paidUntil && now.paidUntil && s.referred_by && s.referred_by > TEST_SHOPS_UP_TO) {
      (extraTags[s.referred_by] = extraTags[s.referred_by] || []).push('referral - rewarded');
    }

    // Stage: only Shop Created -> First Product Added -> First Order here. Paying comes from the "plan - paid" tag
    // (workflow "Paid") and Churned from "Shop Paused", so the bridge never fights the workflows.
    let stageId = null;
    let reopen = false;
    const idx = STAGES.indexOf(now.stage);
    if (idx >= 1 && idx <= 3) {
      if (!prev) stageId = ids.stages[now.stage];                       // first run or new shop: set it
      else if (idx > STAGES.indexOf(prev.stage)) { stageId = ids.stages[now.stage]; reopen = true; } // moved forward
    }

    const fields = [
      ['ShopBot Shop ID', s.id], ['Product Count', s.products], ['Order Count', s.orders],
      ['Signup Date', date(s.signup_date)], ['Last Active Date', date(s.last_active_date)],
      ['Trial End Date', date(s.trial_end_date)], ['Plan', PLAN[s.subscription]],
      ['Payment Due Date', date(s.pay_due_date)], ['Free Orders Used', s.free_orders_used],
    ];
    if (!prev) fields.push(['Shop Name', `Shop ${pad(s.id)}`]);
    if (isNew) fields.push(['Lead Source', 'Telegram']);
    const contact = {
      locationId: ids.locationId, email: email(s.id), firstName: `Owner ${pad(s.id)}`, lastName: 'ShopBot',
      customFields: fields.filter(([, v]) => v !== undefined).map(([name, v]) => ({ id: ids.fields[name], field_value: v })),
    };
    items.push({ shopId: s.id, isNew, contact, tags, removeTags, stageId, reopen, opportunityName: `Shop ${pad(s.id)}` });
  }

  for (const [id, tags] of Object.entries(extraTags)) {
    const item = items.find(i => i.shopId === Number(id));
    if (item) item.tags.push(...tags);
    else items.push({ shopId: Number(id), isNew: false, contact: { locationId: ids.locationId, email: email(id) },
                      tags, removeTags: [], stageId: null, reopen: false, opportunityName: `Shop ${pad(id)}` });
  }
  return { items, snapshot: { shops: after, at: feed.generated_at } };
}

if (typeof module !== 'undefined') module.exports = { plan };
