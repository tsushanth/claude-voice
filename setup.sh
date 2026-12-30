#!/bin/bash
# Installs claude-voice as a login service on this Mac. Safe to run again. Remove with: ./setup.sh --remove
set -euo pipefail
cd "$(dirname "$0")"; DIR=$PWD; LABEL=com.claude-voice.server; PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"; LOG="$HOME/Library/Logs/claude-voice.log"; DOM="gui/$(id -u)"
stop() { launchctl bootout "$DOM/$LABEL" 2>/dev/null || true; for _ in 1 2 3 4 5 6 7 8; do launchctl print "$DOM/$LABEL" >/dev/null 2>&1 || return 0; sleep 0.5; done; }
if [ "${1:-}" = --remove ]; then stop; rm -f "$PLIST"; echo "Service removed. The folder is untouched."; exit 0; fi
for c in node claude whisper-server; do command -v $c >/dev/null || { echo "Missing: $c  (node: nodejs.org, claude: claude.com/claude-code, whisper-server: brew install whisper-cpp)"; exit 1; }; done
[ -d node_modules ] || npm ci
SHA=394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2; M=models/turbo.bin; mkdir -p models state; chmod 700 state
if [ ! -f $M ]; then echo "Downloading the speech model (574 MB)"; curl -fL --progress-bar -o $M.part https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin; mv $M.part $M; fi
[ "$(shasum -a 256 $M | cut -d' ' -f1)" = $SHA ] || { echo "Speech model checksum mismatch: delete $M and run again"; exit 1; }
VSHA=29940d98d42b91fbd05ce489f3ecf7c72f0a42f027e4875919a28fb4c04ea2cf; V=models/silero.bin # small check for whether anyone spoke; optional
if [ ! -f $V ]; then curl -fsSL -o $V.part https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin && [ "$(shasum -a 256 $V.part | cut -d' ' -f1)" = $VSHA ] && mv $V.part $V || { rm -f $V.part; echo "Could not get the speech detector; continuing without it"; }; fi
OSHA=ce2c5db3fb2c438f1d58de35577c951bc27ea0d41ef74968de4a480a1a59e39b; O=models/voice.onnx # tells the owner's whisper from other people; optional
if [ ! -f $O ]; then curl -fsSL -o $O.part https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/wespeaker_en_voxceleb_resnet34_LM.onnx && [ "$(shasum -a 256 $O.part | cut -d' ' -f1)" = $OSHA ] && mv $O.part $O || { rm -f $O.part; echo "Could not get the voice check; continuing without it"; }; fi
# node must be the service itself: macOS grants folder access per program
cat > "$PLIST" <<P
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key><string>$LABEL</string>
<key>ProgramArguments</key><array><string>$(command -v node)</string><string>$DIR/src/server.mjs</string></array>
<key>WorkingDirectory</key><string>$HOME</string><key>ProcessType</key><string>Interactive</string><key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>10</integer>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>$PATH</string><key>CLAUDE_BIN</key><string>$(command -v claude)</string>${CLAUDE_CONFIG_DIR:+<key>CLAUDE_CONFIG_DIR</key><string>$CLAUDE_CONFIG_DIR</string>}</dict>
<key>StandardOutPath</key><string>$LOG</string><key>StandardErrorPath</key><string>$LOG</string></dict></plist>
P
plutil -lint "$PLIST" >/dev/null; stop; launchctl bootstrap "$DOM" "$PLIST"
for _ in $(seq 1 20); do curl -fs -o /dev/null http://127.0.0.1:8791/ && break; sleep 0.5; done
curl -fs -o /dev/null http://127.0.0.1:8791/ || { echo "Did not start. See $LOG"; exit 1; }
IP=$( (command -v tailscale >/dev/null && tailscale ip -4 2>/dev/null) | head -1 || true)
echo "Running. Phone address: http://${IP:-<turn Tailscale on>}:8791"; node src/pair.mjs
