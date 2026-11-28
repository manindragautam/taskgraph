#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Load optional overrides from .env if present
if [[ -f "$ROOT_DIR/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env"
  set +a
fi

PROJECT_DIR="${TASKGRAPH_PROJECT_DIR:-$ROOT_DIR}"
BUN_BIN="${TASKGRAPH_BUN_PATH:-$(command -v bun || echo /opt/homebrew/bin/bun)}"
APP_PORT="${PORT:-4321}"
APP_DIR="${1:-$HOME/Desktop/TaskGraph.app}"

CONTENTS_DIR="$APP_DIR/Contents"
MACOS_DIR="$CONTENTS_DIR/MacOS"
RESOURCES_DIR="$CONTENTS_DIR/Resources"

mkdir -p "$MACOS_DIR" "$RESOURCES_DIR"

swiftc -O \
  -framework AppKit \
  -framework Foundation \
  "$ROOT_DIR/macos/TaskGraphMenu.swift" \
  -o "$MACOS_DIR/TaskGraphMenu"

cat > "$CONTENTS_DIR/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleExecutable</key>
  <string>TaskGraphMenu</string>
  <key>CFBundleIdentifier</key>
  <string>com.local.taskgraph.menubar</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>TaskGraph</string>
  <key>CFBundleDisplayName</key>
  <string>TaskGraph</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>1.0.0</string>
  <key>LSUIElement</key>
  <true/>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>TaskGraphProjectDir</key>
  <string>${PROJECT_DIR}</string>
  <key>TaskGraphBunPath</key>
  <string>${BUN_BIN}</string>
  <key>TaskGraphPort</key>
  <string>${APP_PORT}</string>
</dict>
</plist>
EOF

# Remove legacy .command launcher if present
rm -f "$HOME/Desktop/TaskGraph.command"

echo "Built $APP_DIR (projectDir=$PROJECT_DIR, bun=$BUN_BIN, port=$APP_PORT)"
