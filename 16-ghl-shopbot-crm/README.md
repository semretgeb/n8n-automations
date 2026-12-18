# 16. GoHighLevel CRM for a real SaaS: sign-up → onboarding → pipeline → reactivation → dashboard

A complete GoHighLevel (GHL) sub-account for ShopBot, my Telegram store builder for small shops in Ethiopia, built around the things GHL clients on Upwork ask for most: custom fields and pipelines, a landing page with a form, speed-to-lead follow-up, database reactivation of old leads, smart lists and a reporting dashboard.

It runs on real data: 306 shops that signed up to ShopBot between October and December 2026 were imported into GHL, with names and phone numbers replaced (Owner 200, shop200@example.com) before anything left ShopBot.

![The ShopBot – Overview dashboard](screenshots/6-dashboard.png)

## What's in the account

**Custom fields (12):** Shop Name, Shop Category, Telegram Username, ShopBot Shop ID, Product Count, Order Count, Plan, Signup Date, Last Active Date, Preferred Language, Lead Source and Message Consent.

**Pipeline "ShopBot Shops":** New Sign-up → Shop Created → First Product Added → First Order → Paying → Churned. Every shop has one opportunity, so the board shows where each shop is stuck.

**Tags:** `shopbot`, segment tags (`segment - no products`, `segment - no orders`, `segment - active`, `segment - expired`), campaign tags (`nurture - onboarding`, `nurture - reactivation`, `reactivation - no response`), `replied` and `do not contact`.

**Custom values:** the bot link and the sender name, so every email uses `{{custom_values.shopbot_sender_name}}` and the whole account can be reused as a snapshot for another business.

## 1. Sign-up page and speed to lead

![Landing page with the sign-up form](screenshots/1-landing-page.png)

The landing page `/start` has a form that fills the custom fields, including shop name, category, Telegram username and a consent checkbox.

**Workflow "ShopBot – New Sign-up"** (trigger: form submitted):
1. Tags the contact `shopbot` + `nurture - onboarding`, sets Lead Source = Landing page.
2. Creates the opportunity in **New Sign-up**, named after the shop (`{{contact.shop_name}}`).
3. Sends an internal notification to the team.
4. Sends a welcome email with the bot link, then onboarding emails after 1, 2, 4 and 2 more days.
5. If the shop still hasn't moved forward at the end, marks the opportunity Lost and swaps the tag to `nurture - reactivation`.

![Workflow: new sign-up](screenshots/2-workflow-new-signup.png)

**Workflow "ShopBot – Shop Moved Forward"** (trigger: pipeline stage changed to Shop Created, First Product Added, First Order or Paying) takes the shop out of the onboarding and reactivation workflows and removes their tags, so nobody gets "please create your shop" after they already have.

![Workflow: shop moved forward](screenshots/3-workflow-shop-moved-forward.png)

## 2. Importing the existing shops

`make-import.js` turns the ShopBot admin export into a GHL import file: it skips test shops, replaces personal data, and maps each shop's real progress to a segment tag, a pipeline stage and a plan.

| ShopBot group | Shops | Tag | Pipeline stage |
|---|---|---|---|
| No products yet | 242 | `segment - no products` | Shop Created |
| Products, no orders | 62 | `segment - no orders` | First Product Added |
| Selling | 1 | `segment - active` | First Order |
| Paying | 1 | `segment - active` | Paying |

Imported through GHL's contact import with "Create new opportunities", so each contact arrives with its opportunity already in the right stage.

![Pipeline board after the import](screenshots/5-pipeline-board.png)

## 3. Reactivation campaign

**Workflow "ShopBot – Reactivation"** (trigger: tag `nurture - reactivation` added; stops when the contact replies):
- **If/Else** on the segment: shops with products but no orders get help with getting a first sale; shops with no products get help adding the first product.
- Three emails per branch, 3 and 4 days apart.
- No reply at the end: the opportunity is marked Lost **in the stage it was in** (so the board still shows how far the shop got), the tag `reactivation - no response` is added and `nurture - reactivation` removed.

Moving a shop forward in the pipeline removes it from this workflow too.

![Workflow: reactivation with two branches](screenshots/4-workflow-reactivation.png)
![A contact after the campaign](screenshots/7-contact-record.png)

## 4. Smart lists and dashboard

Smart lists: All shops, New this week, In onboarding, Ready for reactivation (excludes `do not contact`).

![Smart lists](screenshots/8-smart-lists.png)

Dashboard "ShopBot – Overview": shops by stage, open vs lost, and counts for total shops, in onboarding, in reactivation, no response, and shops with products but no orders. Every number was checked against the GHL API.

## Testing

Every workflow was tested end to end with test sign-ups and imported shops, using 2-minute waits before switching to days. The helper scripts read and change the account through the GHL API v2:

| Script | What it does |
|---|---|
| `setup.js` | Creates the custom fields and tags (safe to run again) and writes their IDs to `ids.json` |
| `make-import.js` | Builds the import CSV from the ShopBot export, without personal data |
| `check.js <email>` | Prints a contact's tags, custom fields and opportunity stage/status |
| `tag.js <email> <tag> [--remove]` | Adds or removes a tag, to start a workflow for a test |
| `count.js` | Contacts per tag and opportunities per stage, to check the dashboard |
| `stop-a.js` | Bulk clean-up: removes contacts from a workflow and resets their tags |

The sandbox account blocks outgoing email, so the emails show as "blocked" in the conversation; the workflow history shows every step running.

## Setup

1. In the sub-account: Settings → Private Integrations → create a token with contacts, opportunities, custom fields, custom values, tags, forms and workflows scopes.
2. Put `GHL_TOKEN` and `GHL_LOCATION_ID` in `../13-ghl-speed-to-lead/.env` (the scripts share project 13's sandbox account) and run `node setup.js`.
3. Create the "ShopBot Shops" pipeline in the UI (the API token can't create pipelines), then run `node setup.js` again to save the stage IDs.
4. Build the form, landing page and three workflows as described above, then import the CSV from `make-import.js` with "Create new opportunities".
