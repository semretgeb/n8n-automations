# 16. GoHighLevel CRM for a real SaaS: sign-up → onboarding → calls → pipeline → reactivation → dashboard

A complete GoHighLevel (GHL) sub-account for ShopBot, my Telegram store builder for small shops in Ethiopia, built around the things GHL clients on Upwork ask for most: custom fields and pipelines, a landing page with a form, speed-to-lead follow-up, a booking calendar with reminders and no-show follow-up, database reactivation of old leads, smart lists and a reporting dashboard.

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

## 4. Onboarding calls: booking, reminders and no-shows

**Calendar "ShopBot Onboarding Call"** (created by `phase3.js`): 20-minute calls, Monday to Friday 09:00 to 17:00 Addis Ababa time, 10 minutes between calls, bookable from 2 hours to 14 days ahead, with rescheduling and cancelling allowed. The booking link is stored in the custom value `shopbot_booking_link`, so the onboarding and reactivation emails can offer a call.

**Workflow "ShopBot – Call Booked"** (trigger: an appointment is booked in that calendar):
- Adds the tag `call - booked` and sends me an internal notification with the shop name, Telegram username and plan.
- Sends a confirmation email, then waits until 1 day before the call for the first reminder and 1 hour before for the second. If the call is booked less than a day ahead, GHL skips the 1-day reminder by itself.

**Workflow "ShopBot – Call No-show"** (trigger: appointment status changed to No Show): swaps `call - booked` for `call - no show`, notifies me and emails the shop the booking link to pick a new time.

**Workflow "ShopBot – Call Done"** (trigger: status changed to Showed): removes `call - booked` and `call - no show` and adds `call - done`.

Tested by booking calls through the API with `book.js` and changing their status with `status.js`. The execution log showed the 1-hour wait holding the contact until exactly an hour before the call and the reminder running at that moment.

## 5. Smart lists and dashboard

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
| `phase3.js` | Creates the onboarding calendar, the call tags and the booking-link custom value (safe to run again) |
| `book.js <email> [minutes]` | Books a test call for a contact, 70 minutes ahead by default |
| `status.js <appointmentId> <status>` | Marks a call as `noshow`, `showed`, `confirmed` or `cancelled`, to test the call-outcome workflows |

The sandbox account has no email credit, so its emails show as failed in the conversation and the execution log; the log still shows every step running in order.

## Setup

1. In the sub-account: Settings → Private Integrations → create a token with contacts, opportunities, custom fields, custom values, tags, forms, workflows and calendars scopes.
2. Put `GHL_TOKEN` and `GHL_LOCATION_ID` in `../13-ghl-speed-to-lead/.env` (the scripts share project 13's sandbox account) and run `node setup.js`.
3. Create the "ShopBot Shops" pipeline in the UI (the API token can't create pipelines), then run `node setup.js` again to save the stage IDs.
4. Build the form, landing page and three workflows as described above, then import the CSV from `make-import.js` with "Create new opportunities".
5. Run `node phase3.js` to create the calendar, then build the three call workflows in section 4.
