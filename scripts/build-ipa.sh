#!/usr/bin/env bash
set -euo pipefail

# Build an iOS .ipa archive for INotes on macOS with Xcode.
#
# Usage:
#   Signed App Store / TestFlight / Ad-Hoc IPA:
#     APPLE_TEAM_ID="YOUR10CHAR" npm run ios:ipa
#     EXPORT_METHOD="ad-hoc" APPLE_TEAM_ID="YOUR10CHAR" npm run ios:ipa
#
#   Unsigned IPA (for AltStore, Sideloadly, or local inspection):
#     npm run ios:ipa -- --unsigned

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IOS_DIR="${ROOT_DIR}/ios/App"
BUILD_DIR="${ROOT_DIR}/build/ios"
ARCHIVE_PATH="${BUILD_DIR}/INotes.xcarchive"
EXPORT_DIR="${BUILD_DIR}/export"
EXPORT_OPTIONS_SRC="${IOS_DIR}/ExportOptions.plist"
EXPORT_OPTIONS_RUNTIME="${BUILD_DIR}/ExportOptions.runtime.plist"
UNSIGNED_MODE="false"

for arg in "$@"; do
  case "$arg" in
    --unsigned)
      UNSIGNED_MODE="true"
      ;;
  esac
done

if [[ "$(uname -s)" != "Darwin" ]] || ! command -v xcodebuild >/dev/null 2>&1; then
  echo "Error: Building an iOS .ipa requires macOS with Xcode installed." >&2
  echo "Run this script on a Mac, or trigger the GitHub Actions workflow (.github/workflows/build-ios-ipa.yml)." >&2
  exit 1
fi

echo "==> Step 1/4: Building web bundle & syncing Capacitor iOS project..."
cd "${ROOT_DIR}"
npm run build
npx cap sync ios

rm -rf "${BUILD_DIR}"
mkdir -p "${BUILD_DIR}" "${EXPORT_DIR}"

echo "==> Step 2/4: Resolving Swift Package dependencies..."
xcodebuild -resolvePackageDependencies \
  -project "${IOS_DIR}/App.xcodeproj" \
  -scheme App

if [[ "${UNSIGNED_MODE}" == "true" ]]; then
  echo "==> Step 3/4: Archiving unsigned Release build..."
  xcodebuild archive \
    -project "${IOS_DIR}/App.xcodeproj" \
    -scheme App \
    -configuration Release \
    -destination "generic/platform=iOS" \
    -archivePath "${ARCHIVE_PATH}" \
    CODE_SIGNING_ALLOWED=NO \
    CODE_SIGNING_REQUIRED=NO \
    CODE_SIGN_IDENTITY=""

  echo "==> Step 4/4: Packaging unsigned INotes-unsigned.ipa..."
  PAYLOAD_DIR="${BUILD_DIR}/Payload"
  mkdir -p "${PAYLOAD_DIR}"
  cp -R "${ARCHIVE_PATH}/Products/Applications/App.app" "${PAYLOAD_DIR}/App.app"
  (
    cd "${BUILD_DIR}"
    zip -qr "${BUILD_DIR}/INotes-unsigned.ipa" Payload
  )
  rm -rf "${PAYLOAD_DIR}"
  echo "Done! Unsigned IPA created at: ${BUILD_DIR}/INotes-unsigned.ipa"
  exit 0
fi

TEAM_ID="${APPLE_TEAM_ID:-}"
if [[ -z "${TEAM_ID}" ]]; then
  TEAM_ID="$(/usr/libexec/PlistBuddy -c 'Print :teamID' "${EXPORT_OPTIONS_SRC}" 2>/dev/null || true)"
fi

if [[ -z "${TEAM_ID}" || "${TEAM_ID}" == "YOUR_APPLE_TEAM_ID" ]]; then
  echo "Error: Set APPLE_TEAM_ID (or replace YOUR_APPLE_TEAM_ID in ios/App/ExportOptions.plist) for a signed .ipa," >&2
  echo "or pass --unsigned to generate an unsigned IPA (npm run ios:ipa -- --unsigned)." >&2
  exit 1
fi

cp "${EXPORT_OPTIONS_SRC}" "${EXPORT_OPTIONS_RUNTIME}"
/usr/libexec/PlistBuddy -c "Set :teamID ${TEAM_ID}" "${EXPORT_OPTIONS_RUNTIME}"
if [[ -n "${EXPORT_METHOD:-}" ]]; then
  /usr/libexec/PlistBuddy -c "Set :method ${EXPORT_METHOD}" "${EXPORT_OPTIONS_RUNTIME}"
fi

echo "==> Step 3/4: Archiving signed Release build (Team ${TEAM_ID})..."
xcodebuild archive \
  -project "${IOS_DIR}/App.xcodeproj" \
  -scheme App \
  -configuration Release \
  -destination "generic/platform=iOS" \
  -archivePath "${ARCHIVE_PATH}" \
  DEVELOPMENT_TEAM="${TEAM_ID}" \
  -allowProvisioningUpdates

echo "==> Step 4/4: Exporting signed .ipa..."
xcodebuild -exportArchive \
  -archivePath "${ARCHIVE_PATH}" \
  -exportOptionsPlist "${EXPORT_OPTIONS_RUNTIME}" \
  -exportPath "${EXPORT_DIR}" \
  -allowProvisioningUpdates

echo "Done! Signed IPA exported inside: ${EXPORT_DIR}"
ls -lh "${EXPORT_DIR}"/*.ipa
