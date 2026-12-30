# HuntMate

HuntMate is a mobile app for job seekers. It shows which applications have gone quiet, helps you follow up, and includes an AI agent that must ask before it changes anything.

It came from a real problem: handling many applications at once and losing track of who still owes a reply.

<p><img src="docs/images/welcome.png" width="240" alt="Welcome page: bars that grow as companies stay quiet, above the line Know who has gone quiet"> <img src="docs/images/today.png" width="240" alt="Today screen: three follow-ups due and a bar for each company, taller when it has been quiet longer"> <img src="docs/images/approval.png" width="240" alt="Agent screen: a drafted message waiting for Approve or Decline"></p>

## What it does

- **Today:** who needs a follow-up, with the number of silent days. Interviews come before plain applications.
- **Jobs:** every application with its stage, dates, notes and saved draft.
- **Agent:** ask about your jobs or anything else. It can also search the web and shows its sources. Free with an account, and no key is needed. It can make real files to download, such as a study guide or a small code project. Lookups run at once. Changes wait for your approval.
- **Match:** paste a job description to see which named skills you have and which are missing.
- **Account (optional):** continue with Google to keep the same list on your phone and computer. Without one, everything stays on the device.
- **App lock (phone app):** optional. Asks for your fingerprint or phone PIN on opening, and after 30 seconds away.

It does not apply to jobs or send messages for you. You copy or share the draft yourself.

## Run it

You need Node 22 and the Expo Go app on your phone.

```bash
npm install
npm start          # scan the QR code with Expo Go
npm run check      # type check and tests
npm run build:web  # static web version in dist/
```

`docs/SETUP.md` covers the Android app file, GitHub and Vercel.

The app starts in basic mode, which works offline. Basic mode is **not AI**: it follows fixed rules through the same agent loop. Real AI comes with an account: sign in with Google and get 10 free questions a day. You can also add your own key in Settings, a free Groq key (`gsk_...`) or a Claude key (`sk-ant-...`, billed to you).

## How the agent works

```mermaid
flowchart LR
  U[You ask] --> M[Model]
  M -->|words| A[Answer]
  M -->|tool call| V{Valid input?}
  V -->|no: error goes back| M
  V -->|lookup| R[Run now] --> M
  V -->|change| P[Approval card]
  P -->|approve: check again, then run| M
  P -->|decline: tell the model| M
```

| Decision | Reason |
|---|---|
| Tools are marked `read` or `write` in code | The model cannot decide for itself that a change is safe |
| Input is checked before the card and again on approval | If the job was edited or deleted in between, the change is refused |
| One zod schema per tool | It checks the input and also tells the model what to send, so they cannot disagree |
| `Provider` interface | Basic rules, Groq, Claude and test scripts all use the same loop |
| At most 8 model turns between approvals | A confused model cannot loop forever and run up a bill |
| Unknown dates stay unknown | A guessed date would produce a wrong follow-up |

## How accounts and sync work

The app always works from the list on the device, so it is fast and works offline. Accounts use Supabase (Google sign-in and Postgres).

| Decision | Reason |
|---|---|
| Row level security on every table | The database refuses rows that are not yours, even if the app has a bug |
| Three-way merge: device, account, and what both held after the last sync | It can tell "deleted here" from "added on the other device" |
| Edits to different fields are joined, and an edit beats a delete | Nothing typed is lost because another device was open |
| A list that could not be read is never synced | An empty screen must not look like deleted jobs |
| Signing out waits until the newest changes are saved | Otherwise they would be lost with the local copy |

To run your own copy, create a Supabase project, run `supabase/setup.sql` and `supabase/ai-limit.sql` in its SQL editor, turn on Google under Authentication, and put your project URL and publishable key in `src/data/cloud.ts` and `server/ai.mjs`. For the included AI, deploy to Vercel and add `GROQ_API_KEY` to the project's environment variables.

## How the included AI works

An API key inside an app or web page can be copied by anyone, so the shared Groq key lives only on the server (`api/ai.mjs` on Vercel).

1. The app sends the question with the person's login.
2. The database checks the login and today's count. Only the function in `supabase/ai-limit.sql` can change that count.
3. The server adds the key and asks Groq. If one model's free limit is full, the next model answers.
4. The answer comes back with the number of questions left. Failed questions are not counted.

The server picks the model, the answer size and the allowed tools, so it cannot be used as an open door to Groq. It stores no chats.

## Code map

```
src/domain/   rules with no UI: dates, follow-ups, skill matching, list changes
src/agent/    loop.ts (the agent), tools.ts (what it can do), providers/ (basic rules, Groq, Claude)
src/data/     saving, accounts, backup and import, sample data
src/screens/  the app screens
server/, api/ the included AI: holds the key and applies the daily limit
supabase/     the database tables and privacy rules
tests/        unit tests, database rule tests on a real Postgres, misbehaving-model tests, and agent scenarios
```

## Privacy

Without an account, jobs stay on the device. With one, your name, email, skills and jobs are stored in Supabase in Mumbai, where only you can read them through the app. The person running the database could technically open it. Signing out clears the device, and Delete my account removes everything. The full text is in `public/privacy.html`.

Nothing goes to an AI until you ask it something. Then the chat, your name, your skills, the job records the agent looks up and its web searches go to Groq, through a small server that stores none of it. With your own key they go straight to Groq or Anthropic. On a phone, the API key is kept in the device's secure store. The key is never part of an export. The app lock hides the screens. It does not encrypt the saved jobs, which rely on Android's own protection.

## Known limits

- Everyone shares one free Groq limit, enough for roughly tens of questions a day in total. Many users would need a paid plan.
- If two devices change the same field of the same job before syncing, the device that syncs last wins.
- Skill matching compares names from a fixed list. It does not judge experience.
- There are no reminders while the app is closed yet.
- The scenarios run against basic mode, so they test the loop and the tools, not how well a model chooses.

## Credit

Designed and built with Claude.
