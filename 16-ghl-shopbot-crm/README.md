# 16. GoHighLevel CRM for a real SaaS: sign-up → onboarding → calls → trial to paid → reviews and referrals → reactivation → n8n bridge → dashboard

A complete GoHighLevel (GHL) sub-account for ShopBot, my Telegram store builder for small shops in Ethiopia, built around the things GHL clients on Upwork ask for most: custom fields and pipelines, a landing page with a form, speed-to-lead follow-up, a booking calendar with reminders and no-show follow-up, trial-to-paid emails, a feedback and referral loop, database reactivation of old leads, an n8n bridge that keeps GHL in step with the live app, smart lists and a reporting dashboard.

It runs on real data: 306 shops that signed up to ShopBot between October and December 2026 were imported into GHL, with names and phone numbers replaced (Owner 200, shop200@example.com) before anything left ShopBot.

![The ShopBot – Overview dashboard](screenshots/6-dashboard.png)

**Install it in your own GHL account:** [GHL snapshot](https://affiliates.gohighlevel.com/?fp_ref=hilcoe-demo-agency-a25b1e&share=J7EuWGTo13B4nqC5rZBf) (pipeline, fields, custom values, tags, forms, calendar, workflows and landing page; no contacts).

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

![The booking page](screenshots/9-booking-page.png)
![Workflow: call booked, confirmation and two reminders](screenshots/10-workflow-call-booked.png)

## 5. Trial to paid ("pay when you sell")

ShopBot's plan: a 10-day free trial, then the first 5 orders every calendar month are free. In a month with more, the shop owes ETB 500 within 7 days, paid inside the bot (💳 Subscription, with Chapa or a payment screenshot the admin approves). Not paid by then, the shop pauses until it is. A quiet month costs nothing, so a shop can go free → payment due → paid → free again every month.

`phase4.js` adds the Trial End Date, Payment Due Date and Free Orders Used fields, the Plan options (Free trial, Free orders, Payment due, Monthly, Expired), the state tags `trial - ending`, `payment - due`, `payment - missed` and `plan - paid`, and the price and free-order count as custom values. The bridge (section 7) adds each state tag when the state starts and removes it when it ends, so the workflows run again every month.

**Workflow "ShopBot – Trial Ending"** (trigger: `trial - ending`, 3 days before the trial ends): explains what happens next (the shop stays open, 5 orders a month free, ETB 500 only in busier months) and offers a call.

**Workflow "ShopBot – Payment Due"** (trigger: `payment - due`): notifies me and emails "great month, you passed 5 orders, please pay by {date}"; 4 days later, if the tag is still there, a "3 days left" reminder.

**Workflow "ShopBot – Shop Paused"** (trigger: `payment - missed`): sets Plan to Expired and sends "your shop is paused, nothing is deleted". After 3 days without payment it asks what stopped them and offers a call. After 4 more days the opportunity moves to **Churned** and is marked Lost, and `segment - expired` is added.

**Workflow "ShopBot – Paid"** (trigger: `plan - paid`): sets Plan to Monthly, clears the trial and payment tags, removes the shop from the three workflows above, moves the opportunity to **Paying**, notifies me and sends a short receipt.

Tested with test shops made by `trialshop.js`: one went through two months of billing (due → paid → due again → missed: Plan Monthly, then Expired), and the earlier trial shops paid partway or never paid (Paying, or Churned / Lost after the waits).

![Workflow: payment due, with a reminder if still unpaid](screenshots/11-workflow-payment-due.png)

## 6. Reviews and referrals

ShopBot already has a referral program: each shop has an invite link, and when an invited shop pays its first month the inviter gets 30 days free. `phase6.js` adds the feedback fields (ShopBot Rating 1 to 5, Feedback, Share Permission), a Referred By field, the review and referral tags, and the link to the "ShopBot Feedback" form as a custom value.

**Workflow "ShopBot – Review Request"** (trigger: opportunity moved to Paying): 7 days later it tags `review - asked` and emails the 30-second feedback form.

**Workflow "ShopBot – Feedback Received"** (trigger: the feedback form is submitted):
- **Rating 4 or 5:** tag `review - happy`, a notification with the comment and whether it may be shared, and an email asking them to invite another seller with their link.
- **Rating 1 to 3:** tag `review - unhappy`, an urgent notification, a task "Call &lt;shop&gt; about their feedback" due the next day, and an apology email with the booking link.

Every shop gets the same form and only the follow-up differs, so there is no review gating (sending only happy customers to a public review site, which Google doesn't allow).

**Workflow "ShopBot – Referral Rewarded"** (trigger: `referral - rewarded`, added when ShopBot gives the inviter the free month): a notification and a thank-you email, then the tag is removed so the next referral runs it again.

Tested by moving a test shop to Paying, sending the form once with a 5 and once with a 2, and adding the referral tag. The Add Task step needs a user in the sub-account to assign the task to: in an account with no staff, GHL skips it.

![Workflow: feedback received, happy and unhappy branches](screenshots/12-workflow-feedback.png)

## 7. The ShopBot → GHL bridge (n8n)

The workflows above react to tags and stage changes. This n8n workflow makes them happen by themselves, from what shop owners actually do in the bot.

**ShopBot side:** a read-only endpoint `GET /crm/shops`, protected by a key in the `X-CRM-Key` header, returns one row per shop: ID, sign-up date, pipeline stage, product and order counts, plan, subscription state (trial, trial ending, free orders, payment due, paid, missed payment…), free orders used this month, trial end, payment due date, paid until, who referred it and when the owner was last active. It sends **no names, usernames or phone numbers**, and a test in ShopBot checks that. GHL only ever sees `Owner 123`, `shop123@example.com`, `Shop 123`.

**n8n workflow "ShopBot -> GHL bridge"** (`gen-bridge.js` builds it, export in `shopbot-ghl-bridge.json`), every 15 minutes:
1. Reads the feed.
2. **What changed:** compares it with the last run, kept in the workflow's static data (`bridge-logic.js`). Only shops that changed go on.
3. Upserts each changed contact (fields: products, orders, plan, trial end, last active). New sign-ups appear as new contacts.
4. Adds and removes state tags, which start the workflows: `trial - ending` (3 days left), `payment - due`, `payment - missed`, `plan - paid` (each removed when that state ends, so next month's bill starts the workflows again), and `referral - rewarded` on the inviting shop when a shop it referred pays for the first time.
5. Moves the opportunity forward (Shop Created → First Product Added → First Order) and reopens it if a reactivation had marked it Lost. Stages never move back, and Paying and Churned stay with the workflows that own them.
6. **Save progress:** only when every GHL call worked does this run become the new "last run", so a failed run is simply redone next time. Every call is safe to repeat.

The GHL token allows 25 requests per 10 seconds and 10,000 a day, and other scripts share it, so calls go out one every 0.6 seconds. A failed call doesn't stop the run or resend everything: it is marked on its row, and Save progress then keeps the last snapshot so the next run redoes those changes. A full sync of 344 shops takes about 11 minutes. After that a run usually finds a handful of changes, or none, and takes a second.

`bridge-test.js` checks the logic without touching GHL: first run, a quiet run, new shops, forward and backward stage changes, each subscription change and the referral reward.

![The n8n bridge workflow](screenshots/13-n8n-bridge.png)

## 8. Smart lists and dashboard

Smart lists: All shops, New this week, In onboarding, Ready for reactivation (excludes `do not contact`).

![Smart lists](screenshots/8-smart-lists.png)

Dashboard "ShopBot – Overview": shops by stage, open vs lost, and counts for total shops, in onboarding, in reactivation, no response, and shops with products but no orders. Every number was checked against the GHL API.

## 9. Seller funnel (landing page to booked call)

![The landing page](screenshots/14-funnel-landing.png)

Funnel **ShopBot – Sellers** in GHL Sites, four steps:

| Step | What it does |
|---|---|
| Landing | Main page with an English / Amharic switch. "Open my shop free" goes straight to the bot; "Get free setup help" goes to the next step |
| Setup help | The **ShopBot Sign-up** form. Submitting it starts **ShopBot – New Sign-up**, then opens the booking step |
| Book a call | The **ShopBot Onboarding Call** calendar. Booking starts **ShopBot – Call Booked**, then redirects to the thank-you step |
| Thank you | Confirms the booking and links to the bot |

Each page is one **Custom JS/HTML** element; the code is in [`funnel/`](funnel) (`landing.html`, `help.html`, `call.html`, `thanks.html`). The form and calendar are GHL's own embeds, so submissions and bookings land in the CRM and fire the workflows. The form's "On submit → Open URL" and the calendar's redirect link the steps together.

![The help page with the sign-up form](screenshots/15-funnel-help-form.png)
![The funnel steps in GHL](screenshots/16-funnel-steps.png)

Tested end to end with a test contact: the form created the contact and the opportunity (tags `shopbot`, `nurture - onboarding`), the booking created a confirmed appointment and the tag `call - booked`, and the visitor ended on the thank-you page.

## 10. Meta Pixel and Conversions API

The funnel reports to a Meta dataset twice: from the visitor's browser (Pixel) and from the server (Conversions API), so conversions still count when a browser blocks the Pixel.

**Browser (Pixel)**, in the funnel page code:

| Page | Events |
|---|---|
| Landing | PageView, plus custom event `OpenBot` on "Open my shop free" |
| Setup help | PageView |
| Book a call | PageView + **Lead** (the visitor lands here right after the form) |
| Thank you | PageView + **Schedule**, plus `OpenBot` |

![Browser events in Meta Test Events](screenshots/17-meta-test-events-browser.png)

**Server (Conversions API)** through a small Cloudflare Worker, [`capi-worker/`](capi-worker):

1. A **Webhook** step in **ShopBot – New Sign-up** (event Lead) and **ShopBot – Call Booked** (event Schedule) posts the contact to the worker.
2. The worker adds the event time, SHA-256 hashes email, phone, name and the GHL contact id, and sends the event to Meta's Graph API with an event id per contact and event.
3. The Meta token and the relay key are Cloudflare secrets; requests without the key get a 404.

GHL's built-in "Meta Conversion API" action was tried first: it reported success, but no event reached Meta, so it was replaced by the relay.

![GHL log: the webhook's reply shows Meta received the event](screenshots/18-ghl-capi-relay-log.png)

Tested with test contacts: the browser events appeared in Meta Test Events, and the webhook step logged Meta's reply `events_received: 1` with no warnings for each server event. The test event code has since been removed, so events now count as live.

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
| `phase4.js` | Creates the Trial End Date field, the trial and plan tags and the price custom value (safe to run again) |
| `trialshop.js <n> "<shop>" [daysLeft]` | Creates a test shop on a free trial (`test<n>@example.com`) with its opportunity |
| `phase6.js` | Creates the feedback and referral fields and tags, and saves the feedback form link once the form exists (safe to run again) |
| `bridge-logic.js` | Works out what changed between two ShopBot feeds and what to send to GHL (used inside the n8n workflow) |
| `bridge-test.js [feed.json]` | Checks the bridge logic with made-up shops; with a real feed, shows what a first run would do |
| `gen-bridge.js [export]` | Builds the n8n bridge workflow: real IDs for import, or placeholders for GitHub |

The sandbox account has no email credit, so its emails show as failed in the conversation and the execution log; the log still shows every step running in order.

## Setup

**Fastest:** install the [snapshot](https://affiliates.gohighlevel.com/?fp_ref=hilcoe-demo-agency-a25b1e&share=J7EuWGTo13B4nqC5rZBf) into a new sub-account, then set the custom values (sender name, bot link, booking link, feedback form link, price) and add a staff user. The steps below rebuild it from scratch with the scripts.

1. In the sub-account: Settings → Private Integrations → create a token with contacts, opportunities, custom fields, custom values, tags, forms, workflows and calendars scopes.
2. Put `GHL_TOKEN` and `GHL_LOCATION_ID` in `../13-ghl-speed-to-lead/.env` (the scripts share project 13's sandbox account) and run `node setup.js`.
3. Create the "ShopBot Shops" pipeline in the UI (the API token can't create pipelines), then run `node setup.js` again to save the stage IDs.
4. Build the form, landing page and three workflows as described above, then import the CSV from `make-import.js` with "Create new opportunities".
5. Run `node phase3.js` to create the calendar, then build the three call workflows in section 4.
6. Run `node phase4.js`, then build the three trial workflows in section 5.
7. Run `node phase6.js`, build the "ShopBot Feedback" form with the new fields, run `node phase6.js` again to save its link, then build the three workflows in section 6. Add at least one staff user so the follow-up task can be assigned.
8. Bridge: set `CRM_KEY` on the ShopBot server, put `SHOPBOT_CRM_URL` and `CRM_KEY` in this folder's `.env`, create an n8n Header Auth credential "ShopBot CRM key" (header `X-CRM-Key`), then `node gen-bridge.js`, import `bridge-live.json` into n8n and activate it.
