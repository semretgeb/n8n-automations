# 12. AI voice receptionist: ElevenLabs voice agent → n8n → Google Calendar, Sheets and Telegram

Sara answers the phone for a demo dental clinic (Bright Smile Dental). She answers questions about opening hours, prices and the address, checks free appointment times in Google Calendar, books an appointment after the caller confirms the details, and takes a message when she can't help. After every call the clinic gets a short summary on Telegram.

The voice side runs on ElevenLabs Agents. Each of Sara's tools is a webhook into one n8n workflow, so all the business logic (opening hours, double-booking checks, where data is saved) lives in n8n, where it is easy to change.

## What it does

- **Answers clinic questions** from a fixed list of facts in the system prompt: hours, address, prices, payment. She never invents anything and gives no medical advice; for an emergency she tells the caller to ring 999.
- **Checks free times**: `check_availability` turns "tomorrow" into a date, n8n reads that day's events from Google Calendar and returns the free 30-minute slots between 9am and 5pm (Sunday closed, nothing sooner than an hour from now). Sara offers two or three of them, not the whole list.
- **Books appointments**: after Sara repeats the name, day, time and phone number and the caller says yes, `book_appointment` checks the slot again (so two callers can't get the same time), creates the Calendar event and adds a row to the Bookings sheet. Times outside opening hours or already taken come back as a short instruction Sara reads, for example "already taken, offer another free time". If the same caller is already in that slot (a retry after the call was interrupted), it is confirmed instead of booked twice, and the booking tool can't be interrupted while it runs.
- **Takes messages**: `take_message` saves the caller's name, number and message to the Messages sheet and alerts the owner on Telegram.
- **Call summary**: when a call ends, ElevenLabs sends its post-call webhook and n8n posts the length, result and ElevenLabs' summary of the call to Telegram.

```
📞 New message for Bright Smile
From: Jane Smith (+44 7700 900123)
Please call me back about whitening.
```

## Flow

One n8n workflow, four short chains (one per webhook):

- `sara-availability`: Webhook → Code (day window, Sunday and past-date checks) → Google Calendar get events → Code (free 30-minute slots) → Respond to Webhook
- `sara-book`: Webhook → Code (validate date, time and opening hours) → Google Calendar get events in that slot → Code (clash check) → IF free → Google Calendar create event → Google Sheets append → reply, or reply with the reason it can't be booked
- `sara-message`: Webhook → Google Sheets append → Telegram alert → Respond to Webhook
- `sara-call-ended`: Webhook (responds immediately) → Code (summary text) → Telegram

ElevenLabs sends tool values as a plain JSON body (`{"date": "2026-12-05"}`) and reads back `{"result": "..."}`, so every reply is one sentence written for Sara to say.

## Files

- `ai-voice-receptionist.json`: the n8n workflow
- `elevenlabs-agent.md`: Sara's first message, system prompt and the three webhook tool definitions

## Setup

1. Create a Google Calendar (time zone London) and a Google Sheet with two tabs: `Bookings` (Booked at, Name, Phone, Reason, Appointment) and `Messages` (Received at, Name, Phone, Message).
2. Import `ai-voice-receptionist.json` into n8n, add Google Calendar, Google Sheets and Telegram credentials, and replace `YOUR_CALENDAR_ID`, `YOUR_GOOGLE_SHEET_ID` and `OWNER_CHAT_ID`. Publish the workflow.
3. n8n must be reachable from the internet (n8n Cloud, a server, or a tunnel such as ngrok).
4. In ElevenLabs Agents, create the agent and the three webhook tools from `elevenlabs-agent.md`, pointing at `https://<your-n8n>/webhook/sara-availability`, `/sara-book` and `/sara-message`. Turn on the End call system tool.
5. Add a post-call webhook (transcript events) to `https://<your-n8n>/webhook/sara-call-ended` and enable it for the agent.

The ElevenLabs free plan includes 15 call minutes a month, enough to build and test. Use a fast model for the agent (Claude Haiku 5.5, no reasoning): a slow model leaves long pauses on a phone call.
