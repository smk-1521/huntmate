# HuntMate

HuntMate is a mobile app for job seekers. It shows which applications have gone quiet, helps you follow up, and includes an AI agent that must ask before it changes anything.

It came from a real problem: handling many applications at once and losing track of who still owes a reply.

<p><img src="docs/images/welcome.png" width="240" alt="Welcome page: bars that grow as companies stay quiet, above the line Know who has gone quiet"> <img src="docs/images/today.png" width="240" alt="Today screen: three follow-ups due and a bar for each company, taller when it has been quiet longer"> <img src="docs/images/approval.png" width="240" alt="Agent screen: a drafted message waiting for Approve or Decline"></p>

## What it does

- **Today:** who needs a follow-up, with the number of silent days. Interviews come before plain applications.
- **Jobs:** every application with its stage, dates, notes and saved draft.
- **Agent:** ask about your jobs or anything else. With a free Groq key it can also search the web and shows its sources. Lookups run at once. Changes wait for your approval.
- **Match:** paste a job description to see which named skills you have and which are missing.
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

The app starts in basic mode, which works offline. Basic mode is **not AI**: it follows fixed rules through the same agent loop. For real AI, add your own key in Settings: a free Groq key (`gsk_...`, open model GPT-OSS 120B) or a Claude key (`sk-ant-...`, billed to your account).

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

## Code map

```
src/domain/   rules with no UI: dates, follow-ups, skill matching, list changes
src/agent/    loop.ts (the agent), tools.ts (what it can do), providers/ (basic rules, Groq, Claude)
src/data/     saving, backup and import, sample data
src/screens/  the app screens
tests/        unit tests, misbehaving-model tests, and agent scenarios
```

## Privacy

Data stays on the phone unless you add an AI key. Then the chat, your name, your skills and the job records the agent looks up, and its web searches, go to the service the key belongs to: Groq or Anthropic. On a phone, the API key is kept in the device's secure store. The key is never part of an export. The app lock hides the screens. It does not encrypt the saved jobs, which rely on Android's own protection.

## Known limits

- The user brings their own API key. A public release should call the AI through a server that holds the key, checks who is calling and limits usage.
- Skill matching compares names from a fixed list. It does not judge experience.
- There are no reminders while the app is closed yet.
- The scenarios run against basic mode, so they test the loop and the tools, not how well a model chooses.

## Credit

Designed and built with Claude.
