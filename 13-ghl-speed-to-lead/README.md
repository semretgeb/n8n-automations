# 13. AI speed-to-lead for GoHighLevel: form → Claude → GHL pipeline, and GHL → n8n → Telegram

Two n8n workflows that connect GoHighLevel (GHL) both ways, for a demo dental clinic (Smile Dental Clinic).

- **Speed to lead (n8n → GHL):** a new lead from any form is scored by Claude and is in the clinic's GHL pipeline within seconds, with tags, AI custom fields, a note, and a call task plus Telegram alert for hot leads.
- **Deal updates (GHL → n8n):** when staff drag a deal to Booked or Won in GHL, a GHL workflow sends it to n8n, which alerts the clinic on Telegram and writes a note back on the contact.

Built and tested on a real GHL sub-account with the GHL API v2 and a Private Integration token.

![The n8n speed-to-lead workflow](screenshots/1-n8n-speed-to-lead.png)

## 1. Speed to lead (`ghl-speed-to-lead.json`)

Any form (website, Facebook lead ad, Tally, Typeform) POSTs `name, email, phone, message, source` to the webhook.

1. **Claude Haiku 5.5** scores the lead 1–10 using the clinic's rules (pain or emergency = 9–10, clear need = 7–8, price questions = 4–6, browsing = 1–3), names the service, writes a one-line summary for staff and a first SMS reply that uses only the clinic's real facts.
2. **Contact upsert** in GHL (no duplicates): tags `n8n-lead` + `ai-hot` / `ai-warm` / `ai-cold`, and custom fields AI Score, AI Temperature, AI Service, AI Summary, AI Reply.
3. **Opportunity upsert** into the "New Leads" pipeline at the matching stage: Hot - Call Now, Warm - Follow Up or Cold - Nurture.
4. **Note** on the contact with the score, summary, original message and suggested reply.
5. **Hot leads (8+):** a GHL task "Call … now" due in 15 minutes, and a Telegram alert.

The AI Reply is stored in a custom field, so a GHL workflow triggered by the `ai-hot` / `ai-warm` tag can send it by SMS from the clinic's own GHL number.

Test results with three sample leads:

| Lead | Message | Score | GHL stage |
|---|---|---|---|
| Hanna | "Really bad toothache since last night, cheek is swelling, can I come in today?" | 10 hot | Hot - Call Now + task + Telegram |
| Daniel | "How much is teeth whitening? Before my wedding next year." | 5 warm | Warm - Follow Up |
| Sam | "Just browsing your site, nice pictures" | 2 cold | Cold - Nurture |

![Leads sorted into the GHL pipeline](screenshots/2-ghl-pipeline-board.png)
![Contact with AI fields and note](screenshots/3-ghl-contact-ai-fields.png)
![Telegram alert for a hot lead](screenshots/4-telegram-hot-lead.png)

## 2. Deal updates (`ghl-deal-updates.json`)

In GHL: a workflow with the trigger **Pipeline Stage Changed** (in pipeline "New Leads") and a **Webhook** action that POSTs to the n8n webhook `ghl-deal-update`.

In n8n: read the deal (GHL sends field names that vary by trigger, so the Code node reads them defensively) → continue only for **Booked** or **Won** → get the contact from the GHL API for the AI score → Telegram message with how long the lead took from first contact → note back on the contact in GHL.

![The GHL workflow](screenshots/6-ghl-workflow-webhook.png)
![The n8n deal updates workflow](screenshots/7-n8n-deal-updates.png)
![Telegram: booked and won](screenshots/5-telegram-booked-won.png)

## Setup

1. **GHL token:** in the sub-account, Settings → Private Integrations (enable it under Settings → Labs if it's missing) → create one with scopes for contacts, opportunities, custom fields, tags, calendars, conversations, locations and users (view + edit).
2. **n8n credential:** Header Auth, name `Authorization`, value `Bearer pit-...`. Call it "GHL Private Integration".
3. **In GHL:** create the "New Leads" pipeline (Hot - Call Now, Warm - Follow Up, Cold - Nurture, Booked, Won) and five contact custom fields (AI Score as a number, AI Temperature, AI Service, AI Summary, AI Reply).
4. **Import** both JSON files and replace the placeholders: `YOUR_LOCATION_ID`, `YOUR_PIPELINE_ID`, `HOT_STAGE_ID`, `WARM_STAGE_ID`, `COLD_STAGE_ID`, the five `..._FIELD_ID` values and `OWNER_CHAT_ID`. The IDs come from `GET /opportunities/pipelines` and `GET /locations/{id}/customFields`.
5. Connect the Anthropic and Telegram credentials, change the clinic facts in **Score the lead**, and publish.
6. **In GHL:** build the deal-update workflow above with your n8n production webhook URL, and publish it.

All GHL calls are plain HTTP Request nodes against `https://services.leadconnectorhq.com` with the header `Version: 2021-07-28`, so the same pattern works for any GHL endpoint.

## Cost

About $0.0005 per lead with Claude Haiku 5.5. GHL API calls are free.
