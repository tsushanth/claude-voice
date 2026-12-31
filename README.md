# claude-voice

Talk to the Claude Code sessions on your Mac from your phone, wherever you are.

You leave your desk with a few Claude Code sessions open. From your phone you ask "what's waiting on me?", hear the answer, tell one session to carry on, and start something new in another project. When the work finishes, your phone tells you what was done, what wasn't, and what needs you.

> **You:** What's waiting on me?
> **Voice:** The billing session wants to know which currency to default to. The website session is still running its tests. Which first?
> **You:** Tell billing to use US dollars, then run the tests.
> **Voice:** Passing that to billing now. I'll read out its answer.
> *(a few minutes later)*
> **Voice:** Billing now defaults to US dollars and all the tests pass. It hasn't pushed anything.

*(An example, not a recording.)*

Unofficial: not made or endorsed by Anthropic. Early and lightly tested, on one Apple silicon Mac and one Android phone with Chrome. iPhone is untested. English only.

**Contents:** [How it works](#how-it-works) · [What you can say](#what-you-can-say) · [Approvals](#approvals) · [Set up](#set-up) · [Safety](#safety) · [Limits](#limits) · [Troubleshooting](#troubleshooting) · [Settings](#settings) · [Code](#code)

## How it works

Everything runs on your Mac. Your phone only shows a web page, records you and speaks the replies.

```mermaid
flowchart LR
  P["Phone page<br/>records and speaks"] <-->|"Tailscale<br/>(private network)"| S["Server<br/>on your Mac"]
  S -->|audio| W["Whisper<br/>speech to text, on your Mac"]
  W -->|text| V["Voice line<br/>small, fast Claude model"]
  V -->|"passes a message on"| O["Sessions you<br/>already have open"]
  V -->|"starts"| T["Voice tasks<br/>new Claude Code sessions"]
  O -->|answer| V
  T -->|"report or question"| V
  V -->|"short spoken reply"| S
```

What happens when you say "tell billing to use US dollars":

1. **Your phone records one turn.** It starts when it hears a voice and stops after 1.5 seconds of silence.
2. **Your Mac turns it into text** with Whisper, after a quick check that someone actually spoke. The audio stays on the Mac and isn't saved.
3. **The voice line decides what you meant.** This is a small Claude model with only a few tools: list sessions, read recent messages, pass on a message, start or stop a task, submit an answer. It can't edit files or run commands. If your words sound cut off, or two sessions could match, it asks you.
4. **The request goes to the right session**, along with the exact words that were heard, so the session can spot a mishearing.
5. **The voice line waits for the answer and reads you a short version.** You can ask for something else in the meantime.

### How it picks a session

It sees the name and folder of every Claude Code session open on your Mac, and matches what you say against them. Clear session names help a lot. You can also tap a session on the page to hear where it stands.

### Three ways it can do the work

| | When it's used | What happens |
|---|---|---|
| **Message an open session** | You mention work that's already open | The real session gets your request, busy or idle. A busy one answers when it gets to it. |
| **Copy a session** | You agree to a copy | A new session starts with the idle session's full history. The original doesn't see the new work. |
| **Start a new task** | You ask for something new | A new Claude Code session starts, in the project folder you name. |

Copies and new tasks are called **voice tasks**. They use your own Claude Code settings, and up to three can work at once.

## What you can say

- "What's waiting on me?"
- "Where does the website session stand?"
- "Tell billing to go with the second option."
- "Start a new task in my notes project: find the broken links and list them."
- "Stop that task."
- "Go to sleep." (turns the mic off)

**Hold the big button to talk,** and let go to send. The mic is on only while you hold it, so background noise can't start a recording or keep one open. Wait for the buzz before you speak. A quick tap keeps listening hands-free instead, until you tap again.

**In a crowded room,** turn on **Quiet mode** and whisper with the mic close to your mouth, such as a wired headset with a boom mic. It turns off the browser's noise suppression, which tends to remove whispers, and listens for much fainter speech. It isn't silent: someone right beside you may still hear you. Turn it off when the mic is far from your mouth, or it will pick up other people.

Tap **Teach it my whisper** and whisper ten short sentences once, and hands-free quiet mode ignores other people. Holding the button skips this check. If it ignores you by mistake, tap **That was me** and it learns from that too. In a small test on studio recordings of four people, it accepted 98% of the owner's whispers, let none of the others' normal voices through, and let 14% of their whispers through. Expect worse in real noise.

You can type instead of talking. Tap the button to interrupt while it's speaking.

**If replies appear but you hear nothing on Android,** Chrome may have lost the phone's speech engine, which happens when that engine updates itself. Refreshing the page doesn't help. Force stop Chrome (hold its icon, **App info**, **Force stop**) and open the page again. Normal tabs come back; incognito tabs don't.

## Approvals

Who is asking decides how you answer:

| What needs you | How you answer |
|---|---|
| A **voice task** asks a question | Say your choice, or tap it on the page |
| A **voice task** wants to do something risky, such as delete or push | Tap **Approve once** or **Decline** on the page. Your voice can't approve it. |
| An **open session** asks you something ordinary | Say the answer, and it's passed on |
| An **open session** shows a permission prompt or a list of choices | Tap your answer on its card on the page, once you've [turned that on](#dialogs-from-open-sessions) |
| An **open session** says it needs your own approval | Tap **Open** next to it and type your answer in the Claude app |

**Why your voice isn't enough for the last one:** your words reach an open session as a message relayed from another session, and Claude Code doesn't treat that as your consent. A permission prompt also needs a button press, not a message.

### Dialogs from open sessions

```bash
node src/ask.mjs on     # "off" takes it out again
```

This adds a [`PermissionRequest` hook](https://code.claude.com/docs/en/hooks#permissionrequest) to `~/.claude/settings.json` and keeps a backup next to it. From then on, a dialog in any session on your Mac also shows as a card on the page. It stays open on the Mac too, and the first answer counts. If the voice service is off, only the Mac shows it. Plan approvals still need the session's own window.

**Open** takes you to that session's chat in the Claude app, or in the browser if the app isn't installed. It appears only for sessions with [Remote Control](https://code.claude.com/docs/en/remote-control) on. To be asked less often, write down in your `CLAUDE.md` what sessions may do without checking with you.

### Warnings from your own jobs

```bash
node src/notice.mjs disk "The disk is almost full."   # show it, or update its text
node src/notice.mjs disk                              # clear it
```

A script on your Mac can put a warning at the top of the page this way. It stays until the script clears it or you hide it. It's read out loud if you're talking with the page when it arrives. If the page is closed, you see it the next time you open it.

## Set up

You need:
- a Mac with Node 22 or later and [Homebrew](https://brew.sh)
- [Claude Code](https://claude.com/claude-code), signed in
- [Tailscale](https://tailscale.com) on both the Mac and the phone, signed in to the same account

**On the Mac:**

```
brew install whisper-cpp
git clone https://github.com/tsushanth/claude-voice && cd claude-voice
./setup.sh
```

This downloads the speech model (574 MB), installs a service that starts when you log in, and prints the address for your phone and a pairing code. The code works once and lasts 10 minutes. For another, run `node src/pair.mjs`.

**On the phone, in Chrome:**

1. Allow the microphone for that address. Browsers block it on plain `http` pages, so open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, add the address that setup printed, enable the flag and relaunch. Tailscale already encrypts the traffic.
2. Open the address and enter the code.
3. Hold **Hold to talk** and speak, or tap it to keep listening.

Tailscale Serve can give you real HTTPS instead of the flag, but it puts your machine's name in a public certificate log and needs your own proxy setup.

**It works away from home**, on mobile data too, as long as Tailscale is connected on both devices and the Mac is awake. The service keeps a plugged-in Mac from going to sleep on its own.

**To uninstall,** run `./setup.sh --remove`, then delete the folder.

## Safety

Read this before you rely on it.

- **A paired phone can run commands on your Mac.** So can anyone who can talk to it while the mic is on.
- **Voice tasks run without the usual permission prompts.** Instead, `src/gate.mjs` decides what needs a tap: deletes, pushes, pull request changes, deploys, sends, other machines, databases, protected settings and tools it doesn't know. Everything else, including file edits and ordinary shell commands, just runs.
- **The gate isn't a sandbox.** It reads the text of the command, so a script that hides a risky action isn't caught. It guards against mistakes and misheard words, not hostile code.
- **The gate doesn't cover sessions you already had open.** Those follow their own permission settings.
- If you don't tap a voice task's request within 30 minutes, the answer is no. A dialog from an open session just stays open.
- With dialogs from open sessions turned on, a paired phone can approve anything those sessions ask for. Only a tap can, never your voice.
- Work starts only from something you said or typed, never because a session's report suggested it.
- The server listens only on localhost and your Tailscale address. Don't put it on the public internet.
- The Mac stores only a hash of the phone's key. To unpair every phone, delete `state/auth.json`.
- **The whisper check isn't a lock.** Someone else whispering may get through. It stores number patterns made from your whispers in `state/voice.json` on your Mac, not the recordings. **Forget my whisper** deletes them.
- The text of what you say goes to Claude, like any other prompt.

## Limits

- Keep the page open with the screen on. If you leave the page, the mic turns off.
- The mic is off while it's speaking, so tap to interrupt instead of talking over it.
- It can pick up people talking nearby. It's told to ask "was that for me?", but don't count on it.
- If two open sessions have the same name, it can't message either until you rename one.
- It follows a request to an open session for up to 3 hours.
- Restarting the service ends any running voice tasks.

## Troubleshooting

| Problem | Try this |
|---|---|
| The page doesn't load | Check that Tailscale is connected on both devices and the Mac is awake |
| "Microphone is blocked for this page" | Check that the address in the Chrome flag matches exactly, including `http://` and the port |
| A session has no **Open** button | Turn on Remote Control for that session, then refresh the page |
| Something is missing after an update | Refresh the page. An open page doesn't update itself. |
| It keeps mishearing a name | Add it to `words` in the settings below |
| Anything else | Look in `~/Library/Logs/claude-voice.log` |

To update, run `git pull && npm ci && ./setup.sh`.

## Settings

Copy `config.example.json` to `config.local.json`, then restart with `./setup.sh`:

- `words`: names that speech recognition gets wrong
- `alwaysAsk`: extra commands that should always need a tap, as regular expressions
- `notes`: what the voice line should know about this Mac, such as where projects live or a script a task can run (up to 2,000 characters)
- `commands`: fixed commands you can run by voice, such as "sync now". Each has `run` (the program and its arguments) and `about` (what it does, so the voice line knows when you mean it). It runs exactly as written, with no tap, only when you ask for it, and the result is read out
- `unloadSpeechAfterMin`: for a Mac short on memory. Whisper leaves memory after this many minutes unused and loads again when you next talk, so that first sentence takes a few seconds longer. Leave it out to keep Whisper loaded

Environment variables: `VOICE_MODEL`, `PORT`, `CLAUDE_BIN`, `WHISPER_SERVER`. The login service doesn't read your shell's variables, so add these to its plist in `~/Library/LaunchAgents`. Running `./setup.sh` again rewrites that file.

If you keep a second Claude Code sign-in in its own folder, run `CLAUDE_CONFIG_DIR=/path/to/folder ./setup.sh` and the service uses that sign-in and its sessions.

"What's waiting on me?" also reads to-do ledgers if you keep them in `~/.claude/threads/<session id>.json`. See `src/ledger.mjs` for the format.

**Cost and sign-in.** It uses your own Claude Code sign-in, so it counts towards your plan's usage. It ignores `ANTHROPIC_API_KEY` unless you set `CLAUDE_VOICE_USE_API_KEY=1`, which bills that key instead. This is for driving your own sessions. Anthropic doesn't allow offering Claude.ai login, or your plan, to other people through a product: use an API key for that, and read [their terms](https://code.claude.com/docs/en/legal-and-compliance).

## Code

It's small, with no build step.

| File | What it does |
|---|---|
| `public/index.html`, `public/ear.js` | The phone page: recording, speaking, sessions and approvals |
| `src/server.mjs` | Web server, pairing and live updates |
| `src/stt.mjs` | Runs Whisper |
| `src/voice.mjs` | Tells your whisper from other people's voices |
| `src/bridge.mjs` | The voice line, its tools and the voice tasks |
| `src/live.mjs` | Passes messages to open sessions and finds their answers |
| `src/gate.mjs` | Decides what needs a tap |
| `src/ask.mjs` | Shows dialogs from open sessions on the page |
| `src/pending.mjs` | Approvals and questions waiting for you |
| `src/ledger.mjs` | Lists open sessions |

`npm test` runs the checks. `node test/live-client.mjs "What's waiting on me?"` holds a real conversation without a phone. Adding `TAP=yes` approves risky steps automatically, so use it with care.

MIT licence. Dependencies, including the Claude Agent SDK, have their own terms.
