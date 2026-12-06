# Reminders and check-ins

SAKI doesn't only answer: she can speak first. That happens in two ways.

## Reminders

Ask her in any chat (dashboard, desktop app, phone, terminal):

| You say | What happens |
|---|---|
| "remind me to drink water in 20 minutes" | A reminder for 20 minutes from now |
| "remind me at 6pm to call mom" | 6:00 PM today (tomorrow if 6 PM has passed) |
| "remind me on Friday at 9 to submit the form" | She works out the date from today's date |
| "what reminders do I have?" | The list, with times |
| "cancel the water reminder" | Deleted |
| "snooze it" / "snooze it for 5 minutes" | Right after a reminder: again in 10 (or 5) minutes |
| "yaad dila dena 7 baje gym jaana hai" | Hinglish works too |

A small ⏰ line in the chat shows what she actually did, so you can see the
reminder really was saved.

When a reminder is due, SAKI says it **on her own**:

- in the dashboard: a chat bubble marked "⏰ Reminder"
- on the desktop: a speech bubble over her head, and she bounces to get your attention
- out loud, if voice output is on (only one app speaks it, the desktop app first, so you
  don't hear it twice)
- in the terminal app: a `⏰ SAKI:` line

Reminders are saved in `data/reminders.json`, so they survive restarts.
They are said only while SAKI is open (the backend plus at least one app, or
the terminal app). If everything was closed when one was due, she says it the
next time you open her: "Sorry, I missed this one (6:00 PM): call mom!".
Repeating reminders ("every day at 8") aren't supported yet.

## Check-ins

Now and then SAKI starts a short chat herself:

- **Good morning**: the first time you show up between 6 and 11 AM, if you haven't
  chatted yet that day.
- **After a quiet stretch**: when you haven't said anything for 2 hours while she's open.

She uses what she remembers about you. If you mentioned an exam or an interview,
she may ask how it went. A check-in never becomes a memory by itself: she
only keeps it in mind for about 30 minutes so she understands your answer.

Check-ins are deliberately rare:

| Setting (`.env`) | Default | Meaning |
|---|---|---|
| `PROACTIVE` | `on` | `off` = no check-ins (reminders still work) |
| `CHECKIN_QUIET_HOURS` | `23-8` | No check-ins from 11 PM to 8 AM (`0-0` = no quiet hours) |
| `CHECKIN_IDLE_MINUTES` | `120` | How long you must be quiet before she checks in |
| `CHECKIN_MIN_GAP_MINUTES` | `180` | At least this long between two check-ins |
| `CHECKIN_MAX_PER_DAY` | `3` | At most this many a day |

She also never checks in while no app is connected, while she's answering
you or talking, or right after a reminder or window comment. Her state
(how many today, when the last one was) is in `data/proactive.json`, so
restarting the server doesn't make her repeat herself.

## How it works (for developers)

- `src/reminders.py`: the reminder store and the four tools the chat model can
  call (`set_reminder`, `list_reminders`, `cancel_reminder`, `snooze_reminder`).
  Like PC control, the tools are only sent when the message sounds like a
  reminder (`wants_reminder`) or right after one was set or said, because the
  tool list costs tokens against Groq's per-minute limit.
- `src/proactive.py`: decides when a check-in is due, and writes the prompt.
- `src/api_server.py`: `proactive_loop()` checks reminders every 5 seconds and
  check-ins every minute; `say_proactively()` pushes an `assistant_message` with
  `"proactive": "reminder" | "checkin"` to every open app.
- The lines go to the next replies as context (`SakiSession.add_proactive_line`),
  never into the history, saved conversations or memory extraction.
