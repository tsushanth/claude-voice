# claude-voice

Talk to the Claude Code sessions on your Mac from your phone. Ask what is waiting on you, start or continue work, answer questions by voice, and approve risky steps with a tap. It tells you what it did, what it did not do, and asks when something is unclear.

Unofficial. Not made or endorsed by Anthropic. Early and lightly tested: one Mac (Apple silicon) and one Android phone (Chrome).

```
phone page (records)  ->  Tailscale  ->  server on your Mac  ->  Whisper (local)  ->  voice line (small, fast model)
phone speech  <-  spoken reply  <-  reports and questions  <-  worker sessions (full Claude Code, your settings)
```

## Set up

You need a Mac, Node 22+, [Claude Code](https://claude.com/claude-code) signed in, and [Tailscale](https://tailscale.com) on the Mac and the phone, signed in to the same account.

```
brew install whisper-cpp
git clone https://github.com/tsushanth/claude-voice && cd claude-voice
./setup.sh
```

It downloads the speech model (574 MB), installs a login service, and prints the phone address and a pairing code (one use, 10 minutes; get another with `node src/pair.mjs`).

On the phone, in Chrome:
1. Browsers only allow the microphone on trusted addresses. Open `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, add the address that setup printed, enable, relaunch. Tailscale already encrypts the traffic. (Tailscale Serve gives real HTTPS instead, but puts your machine's name in a public certificate log, and needs your own proxy setup here.)
2. Open the address, enter the code, tap **Start talking**.

Stop and uninstall: `./setup.sh --remove`. Log: `~/Library/Logs/claude-voice.log`.

## Read this before you rely on it

- **A paired phone can run commands on your Mac.** So can anyone who can talk to it while the mic is on.
- **Worker sessions run without the usual permission prompts.** Instead, `src/gate.mjs` decides what needs a tap: deletes, pushes, pull request changes, deploys, sends, other machines, databases, protected settings, unknown tools. Everything else, including file edits and ordinary shell commands, just runs.
- **The gate is not a sandbox.** It reads the command text. A script that hides a risky action is not caught. It guards against mistakes and misheard words, not hostile code.
- Voice can never approve a gated step. No tap within 30 minutes means no.
- Work starts only in a turn you spoke, never in reaction to a worker's report.
- The server listens on localhost and your Tailscale address only. The Mac stores only a hash of the phone's key. Do not put it on the public internet.
- Audio is transcribed on your Mac and not saved. The text goes to Claude like any other prompt.

## How it behaves

- It lists every session open on your Mac. Tap one to hear where it stands. **Open** takes you to that session in the Claude app (needs Remote Control on), where your answer counts as your own approval.
- A request goes to the session itself, busy or idle, through Claude Code's own session messages, and its answer is read out when it finishes. The session treats it as relayed: it can still ask for your own approval in its window (or in the Claude app through Remote Control).
- If you agree, it can instead work in a copy of an idle session, where risky steps wait for your tap. The original window does not show that work.
- The page must stay open with the screen on. Leaving it turns the mic off.
- Restarting the service ends running voice tasks.
- "What's waiting on me?" lists live sessions. If you keep per-session to-do ledgers in `~/.claude/threads/<session id>.json`, it reads those too (see `src/ledger.mjs`).

## Settings

Copy `config.example.json` to `config.local.json` to add names that speech recognition gets wrong and extra commands that should always ask. Environment: `VOICE_MODEL`, `PORT`, `CLAUDE_BIN`, `WHISPER_SERVER`.

It uses your own Claude Code sign-in and ignores `ANTHROPIC_API_KEY`; set `CLAUDE_VOICE_USE_API_KEY=1` to bill an API key instead. This is for driving your own sessions. Anthropic does not allow offering Claude.ai login, or your plan, to other people through a product: use an API key for that, and read [their terms](https://code.claude.com/docs/en/legal-and-compliance).

## Develop

`npm test` runs the checks. `node test/live-client.mjs "What's waiting on me?"` holds a real conversation without a phone (`TAP=yes` approves gated steps, so use it with care).

MIT licence. Dependencies, including the Claude Agent SDK, have their own terms.
