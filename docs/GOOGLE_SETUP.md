# Connect SAKI to Google Calendar and Gmail

SAKI can read your **calendar** ("what do I have today?", "am I free tomorrow?") and your
**recent unread mail** ("any new emails?"), and uses both in her **morning briefing**.
She can also **add and delete calendar events** ("put gym at 6 pm tomorrow on my calendar",
"remove the dentist appointment on Friday").

- She adds and deletes **right away**; new events go into your main calendar, and deleted
  ones stay in Google Calendar's **Bin** for 30 days if she removed the wrong one.
- **Exception:** if she read your email or the web in the same message, she asks first with
  a Yes/No card (y/n in the terminal app), so an email can never change your calendar.
- **Gmail is read-only.** She can't send, reply to or delete mail, or accept invites.
- From Gmail she reads only **sender, subject, time and a short preview** of unread mail in
  your Primary inbox from the last 3 days, never whole emails or attachments.
- What she reads goes to the chat model (Groq) to answer you, like everything you say to
  her. It is **not stored**: not in the chat history and not as memories.
- Your Google token is saved only on this PC, in `data/google_token.json` (`data/` is never
  committed). `python src\google_services.py disconnect` deletes and revokes it.

Google needs you to create your own small "app" once (about 10 minutes). Nobody else can
use it; it only ever talks to your own account.

## 1. Make the Google Cloud app

1. Open <https://console.cloud.google.com/> and sign in with the Google account SAKI should read.
2. Top bar → project picker → **New project** → name it `SAKI` → **Create**, and select it.
3. **APIs & Services → Library**: search for and **Enable** both
   **Google Calendar API** and **Gmail API**.
4. **Google Auth Platform** (or *APIs & Services → OAuth consent screen*) → **Get started**:
   - App name `SAKI`, your email as support email.
   - Audience: **External**.
   - Contact email: yours. Agree and **Create**.
5. **Audience → Test users → Add users**: add your own Gmail address.
6. **Clients → Create client**:
   - Application type: **Desktop app**, name `SAKI desktop` → **Create**.
   - **Download JSON** and save it as `data\google_client_secret.json` in the SAKI folder.

## 2. Connect

```powershell
python src\google_services.py connect
```

Your browser opens Google's sign-in page. Pick your account. Google shows
*"Google hasn't verified this app"*: that's expected for your own app. Click **Continue**,
allow the Calendar access (see and edit events) and the read-only Gmail access, and you'll
see "SAKI is connected".

**Connected before adding/deleting existed?** She can still read, but to add or delete
events run `connect` once more and allow the new "edit events" access.

Check it:

```powershell
python src\google_services.py test
```

It prints today's events and your latest unread mail. Then restart the backend
(`python src\api_server.py`). The Environment panel shows **Calendar + Gmail: Connected**.

## The 7-day catch

While the app's publishing status is **Testing**, Google lets the access expire after
**7 days**, and SAKI says "Google access expired". Run `connect` again, or avoid it: in
**Google Auth Platform → Audience**, click **Publish app** (status *In production*). You
don't need Google's review for your own use; you'll just see the "unverified app" warning
again when you connect.

## Morning briefing

Her first check-in in the morning (see [REMINDERS_AND_CHECKINS.md](REMINDERS_AND_CHECKINS.md))
becomes a short spoken briefing. You also get it when you say "good morning",
"what's my day?" or "aaj ka plan?". It includes, when available:

- the weather in `BRIEFING_CITY` and top headlines for `BRIEFING_NEWS` (one web lookup),
- today's reminders,
- today's calendar events and who's emailed you (when Google is connected).

Settings in `.env`: `BRIEFING=on|off`, `BRIEFING_CITY=Pune` (empty = no weather),
`BRIEFING_NEWS=India` (empty = no headlines), `GOOGLE=on|off`.

## Commands

| Command | What it does |
|---|---|
| `python src\google_services.py status` | Set up? Connected? |
| `python src\google_services.py connect` | Allow access (opens the browser) |
| `python src\google_services.py test` | Show today's events and unread mail |
| `python src\google_services.py disconnect` | Delete the token and revoke access |

You can also remove access any time at <https://myaccount.google.com/permissions>.
