// Builds the n8n workflow "ShopBot -> GHL bridge": every 15 minutes it reads ShopBot's CRM feed, works out what
// changed since the last run (bridge-logic.js) and updates GoHighLevel: contacts, tags and pipeline stages.
// node gen-bridge.js        -> bridge-live.json (real IDs, for import into the local n8n; git-ignored)
// node gen-bridge.js export -> shopbot-ghl-bridge.json (placeholders, safe for GitHub)
const fs = require('fs');
const path = require('path');

const live = process.argv[2] !== 'export';
const env = Object.fromEntries(fs.readFileSync(path.join(__dirname, '.env'), 'utf8')
  .split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const ghlEnv = Object.fromEntries(fs.readFileSync(path.join(__dirname, '..', '13-ghl-speed-to-lead', '.env'), 'utf8')
  .split(/\r?\n/).filter(l => l.includes('=')).map(l => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
const real = require('./ids.json');

const FIELD_NAMES = ['ShopBot Shop ID', 'Product Count', 'Order Count', 'Signup Date', 'Last Active Date', 'Trial End Date', 'Plan', 'Shop Name', 'Lead Source', 'Payment Due Date', 'Free Orders Used'];
const STAGE_NAMES = ['Shop Created', 'First Product Added', 'First Order'];
const ids = live ? {
  locationId: ghlEnv.GHL_LOCATION_ID,
  pipelineId: real.pipeline.id,
  stages: Object.fromEntries(STAGE_NAMES.map(n => [n, real.pipeline.stages[n]])),
  fields: Object.fromEntries(FIELD_NAMES.map(n => [n, real.fields[n].id])),
} : {
  locationId: 'YOUR_LOCATION_ID',
  pipelineId: 'YOUR_PIPELINE_ID',
  stages: Object.fromEntries(STAGE_NAMES.map(n => [n, `STAGE_ID_${n.toUpperCase().replace(/ /g, '_')}`])),
  fields: Object.fromEntries(FIELD_NAMES.map(n => [n, `FIELD_ID_${n.toUpperCase().replace(/ /g, '_')}`])),
};
const feedUrl = live ? env.SHOPBOT_CRM_URL : 'https://YOUR-SHOPBOT-HOST/crm/shops';
const ghlCred = { httpHeaderAuth: { id: 'GhlPit2026a13cr', name: 'GHL Private Integration' } };
const crmCred = { httpHeaderAuth: { id: 'ShopBotCrmKey16', name: 'ShopBot CRM key' } };

const logic = fs.readFileSync(path.join(__dirname, 'bridge-logic.js'), 'utf8')
  .replace(/^if \(typeof module[^\n]*\n?/m, '');
const code = `// Compares the ShopBot feed with the last run (kept in this workflow's static data) and lists GHL changes.
// The logic is bridge-logic.js, tested by bridge-test.js.
${logic}
const ids = ${JSON.stringify(ids, null, 2)};
const data = $getWorkflowStaticData('global');
const result = plan($input.first().json, data.snapshot, ids);
data.pending = result.snapshot; // becomes the snapshot only when the whole run worked ("Save progress")
return result.items.map(item => ({ json: item }));`;

const GHL = 'https://services.leadconnectorhq.com';
function ghl(name, pos, method, url, body) {
  return {
    name, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: pos,
    parameters: {
      method, url,
      authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
      sendHeaders: true,
      headerParameters: { parameters: [{ name: 'Version', value: '2021-07-28' }, { name: 'Accept', value: 'application/json' }] },
      sendBody: true, specifyBody: 'json', jsonBody: body,
      // This token may make 25 requests per 10 seconds (x-ratelimit-max) and 10,000 a day. One call every 0.6 s is about
      // 17 per 10 s, leaving room for other scripts using the same token.
      options: { batching: { batch: { batchSize: 1, batchInterval: 600 } } },
    },
    credentials: ghlCred,
    // A failed call doesn't stop the run (a node retry would resend every item): it is marked on its row, and
    // "Save progress" then keeps the last snapshot, so the next run redoes these changes. Every call is safe to repeat.
    onError: 'continueRegularOutput',
  };
}
function ifNode(name, pos, expr) {
  return {
    name, type: 'n8n-nodes-base.if', typeVersion: 2.2, position: pos,
    parameters: {
      conditions: {
        options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
        conditions: [{ id: `${name}-c`, leftValue: expr, rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
        combinator: 'and',
      },
      options: {},
    },
  };
}

const nodes = [
  { name: 'Every 15 minutes', type: 'n8n-nodes-base.scheduleTrigger', typeVersion: 1.2, position: [0, 300],
    parameters: { rule: { interval: [{ field: 'minutes', minutesInterval: 15 }] } } },
  { name: 'Get ShopBot shops', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: [220, 300],
    parameters: { url: feedUrl, authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', options: { timeout: 60000 } },
    credentials: crmCred },
  { name: 'What changed', type: 'n8n-nodes-base.code', typeVersion: 2, position: [440, 300], parameters: { jsCode: code } },
  ghl('Save contact in GHL', [660, 300], 'POST', `${GHL}/contacts/upsert`, '={{ JSON.stringify($json.contact) }}'),
  { name: 'Contact id', type: 'n8n-nodes-base.code', typeVersion: 2, position: [880, 300],
    parameters: { jsCode: `// Pairs each GHL answer with its change (the HTTP node keeps the order).
const changes = $('What changed').all();
return $input.all().map((answer, i) => {
  const contactId = (answer.json.contact || {}).id;
  return { json: { ...changes[i].json, contactId, failed: !contactId } };
});` } },
  ifNode('Tags to add?', [1100, 200], '={{ $json.tags.length > 0 && !!$json.contactId }}'),
  ghl('Add tags', [1320, 200], 'POST', `=${GHL}/contacts/{{ $json.contactId }}/tags`, '={{ JSON.stringify({ tags: $json.tags }) }}'),
  ifNode('Tags to remove?', [1100, 640], '={{ $json.removeTags.length > 0 && !!$json.contactId }}'),
  ghl('Remove tags', [1320, 640], 'DELETE', `=${GHL}/contacts/{{ $json.contactId }}/tags`, '={{ JSON.stringify({ tags: $json.removeTags }) }}'),
  ifNode('New stage?', [1100, 420], '={{ !!$json.stageId && !!$json.contactId }}'),
  ghl('Set pipeline stage', [1320, 420], 'POST', `${GHL}/opportunities/upsert`,
    `={{ JSON.stringify(Object.assign({ locationId: '${ids.locationId}', pipelineId: '${ids.pipelineId}', contactId: $json.contactId, pipelineStageId: $json.stageId, name: $json.opportunityName }, $json.reopen ? { status: 'open' } : {})) }}`),
  { name: 'All done', type: 'n8n-nodes-base.merge', typeVersion: 3, position: [1540, 300], parameters: { numberInputs: 6 } },
  { name: 'Save progress', type: 'n8n-nodes-base.code', typeVersion: 2, position: [1760, 300],
    parameters: { jsCode: `// Only when every GHL call worked does this run become the one the next run compares against.
const data = $getWorkflowStaticData('global');
const failed = $input.all().filter(i => i.json.failed || i.json.error).length;
if (failed) return [{ json: { saved: false, failed, note: 'kept the last snapshot: the next run redoes these changes' } }];
if (data.pending) { data.snapshot = data.pending; delete data.pending; }
return [{ json: { saved: true, shops: Object.keys((data.snapshot || {}).shops || {}).length, changes: $input.all().length } }];` } },
];

const link = (from, to, out = 0, input = 0) => ({ node: to, type: 'main', index: input, _from: from, _out: out });
const edges = [
  link('Every 15 minutes', 'Get ShopBot shops'), link('Get ShopBot shops', 'What changed'), link('What changed', 'Save contact in GHL'),
  link('Save contact in GHL', 'Contact id'), link('Contact id', 'Tags to add?'), link('Contact id', 'New stage?'), link('Contact id', 'Tags to remove?'),
  link('Tags to add?', 'Add tags'), link('New stage?', 'Set pipeline stage'),
  link('Add tags', 'All done', 0, 0), link('Tags to add?', 'All done', 1, 1),
  link('Set pipeline stage', 'All done', 0, 2), link('New stage?', 'All done', 1, 3),
  link('Tags to remove?', 'Remove tags'), link('Remove tags', 'All done', 0, 4), link('Tags to remove?', 'All done', 1, 5),
  link('All done', 'Save progress'),
];
const connections = {};
for (const e of edges) {
  const c = connections[e._from] = connections[e._from] || { main: [] };
  (c.main[e._out] = c.main[e._out] || []).push({ node: e.node, type: 'main', index: e.index });
}
for (const c of Object.values(connections)) for (let i = 0; i < c.main.length; i++) c.main[i] = c.main[i] || [];

const wf = { name: 'ShopBot -> GHL bridge', nodes, connections, settings: { executionOrder: 'v1' }, pinData: {} };
if (live) { wf.id = 'ShopBotGhlBridge16'; wf.active = false; wf.staticData = null; } // re-import starts from a first run
for (const n of nodes) if (!live && n.credentials) for (const k in n.credentials) delete n.credentials[k].id;

const out = live ? 'bridge-live.json' : 'shopbot-ghl-bridge.json';
fs.writeFileSync(path.join(__dirname, out), JSON.stringify(live ? [wf] : wf, null, 2));
console.log('wrote', out);
