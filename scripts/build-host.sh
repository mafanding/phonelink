#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${JAVA_HOME:?Set JAVA_HOME to JDK 21}"
: "${ANDROID_HOME:?Set ANDROID_HOME to Android SDK}"
host/gradlew -p host assembleDebug "$@"
python3 scripts/check-host-audio-abi.py
