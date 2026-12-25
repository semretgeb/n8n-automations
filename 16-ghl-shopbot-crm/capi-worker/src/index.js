// GHL -> Meta Conversions API relay.
// GHL's Webhook action POSTs the contact here: /?key=RELAY_KEY&event=Lead (or Schedule).
// The worker adds the event time, SHA-256 hashes the contact details, and sends the event to Meta.
const EVENTS = new Set(["Lead", "Schedule"]);

async function sha256(value) {
  const data = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "GET") return json({ ok: true, service: "shopbot-capi" });
    if (request.method !== "POST") return json({ error: "method not allowed" }, 405);
    if (!safeEqual(url.searchParams.get("key") || "", env.RELAY_KEY || "")) return json({ error: "not found" }, 404);

    const event = url.searchParams.get("event") || "";
    if (!EVENTS.has(event)) return json({ error: "event must be Lead or Schedule" }, 400);

    let body;
    try { body = await request.json(); } catch { return json({ error: "invalid JSON" }, 400); }
    const c = body.contact || {};
    const contactId = body.contact_id || body.id || c.id || "";
    const email = (body.email || c.email || "").trim().toLowerCase();
    const phone = (body.phone || c.phone || "").replace(/\D/g, "");
    const first = (body.first_name || c.firstName || "").trim().toLowerCase();
    const last = (body.last_name || c.lastName || "").trim().toLowerCase();

    const user_data = {};
    if (email) user_data.em = [await sha256(email)];
    if (phone) user_data.ph = [await sha256(phone)];
    if (first) user_data.fn = [await sha256(first)];
    if (last) user_data.ln = [await sha256(last)];
    if (contactId) user_data.external_id = [await sha256(contactId)];
    if (!Object.keys(user_data).length) return json({ error: "no contact details in payload" }, 400);

    const payload = {
      data: [{
        event_name: event,
        event_time: Math.floor(Date.now() / 1000),
        action_source: "system_generated",
        event_id: contactId ? `${event}-${contactId}` : undefined, // one event per contact and type
        user_data,
        custom_data: { content_name: event === "Lead" ? "ShopBot setup help" : "ShopBot onboarding call" },
      }],
    };
    if (env.TEST_EVENT_CODE) payload.test_event_code = env.TEST_EVENT_CODE;

    const res = await fetch(
      `https://graph.facebook.com/${env.GRAPH_VERSION}/${env.PIXEL_ID}/events?access_token=${encodeURIComponent(env.META_CAPI_TOKEN)}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) },
    );
    const meta = await res.json();
    return json({ event, sent_to_meta: res.ok, meta }, res.ok ? 200 : 502);
  },
};
