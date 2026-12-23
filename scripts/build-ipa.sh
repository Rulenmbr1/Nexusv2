#!/usr/bin/env bash
set -euo pipefail

# Build a retroactive in-place iOS .ipa update archive for NeXus on macOS with Xcode.
#
# Output naming:
#   Unsigned: build/ios/NeXus [Version.build] Update-unsigned.ipa
#   Signed:   build/ios/export/NeXus [Version.build] Update.ipa
#
# Usage:
#   Unsigned IPA for sideloading (AltStore, SideStore, Sideloadly, TrollStore):
#     npm run ios:ipa:unsigned
#     (or: bash scripts/build-ipa.sh --unsigned)
#
#   Signed App Store / TestFlight / Ad-Hoc IPA:
#     APPLE_TEAM_ID="YOUR10CHAR" npm run ios:ipa
#     EXPORT_METHOD="ad-hoc" APPLE_TEAM_ID="YOUR10CHAR" npm run ios:ipa

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IOS_DIR="${ROOT_DIR}/ios/App"
BUILD_DIR="${ROOT_DIR}/build/ios"
ARCHIVE_PATH="${BUILD_DIR}/NeXus.xcarchive"
EXPORT_DIR="${BUILD_DIR}/export"
EXPORT_OPTIONS_SRC="${IOS_DIR}/ExportOptions.plist"
EXPORT_OPTIONS_RUNTIME="${BUILD_DIR}/ExportOptions.runtime.plist"
UNSIGNED_MODE="false"

NEXUS_VERSION="$(node -e "const p=require('${ROOT_DIR}/package.json'); console.log(p.nexusVersion || p.version.replace(/\\.0$/, ''));")"
UPDATE_LABEL="NeXus ${NEXUS_VERSION} Update"

for arg in "$@"; do
  case "$arg" in
    --unsigned)
      UNSIGNED_MODE="true"
      ;;
  esac
done

if [[ "$(uname -s)" != "Darwin" ]] || ! command -v xcodebuild >/dev/null 2>&1; then
  echo "Error: Building an iOS .ipa requires macOS with Xcode installed." >&2
  echo "Run 'npm run ios:ipa:unsigned' on a Mac, or trigger the GitHub Actions workflow (.github/workflows/build-ios-ipa.yml)." >&2
  exit 1
fi

echo "==> Step 1/4: Building native iOS web bundle & syncing Capacitor project (${UPDATE_LABEL})..."
cd "${ROOT_DIR}"
npm run ios:build:web
npx cap sync ios

rm -rf "${BUILD_DIR}"
mkdir -p "${BUILD_DIR}" "${EXPORT_DIR}"

echo "==> Step 2/4: Resolving Swift Package dependencies..."
xcodebuild -resolvePackageDependencies \
  -project "${IOS_DIR}/App.xcodeproj" \
  -scheme App

if [[ "${UNSIGNED_MODE}" == "true" ]]; then
  echo "==> Step 3/4: Archiving unsigned Release build (arm64 generic/platform=iOS)..."
  xcodebuild archive \
    -project "${IOS_DIR}/App.xcodeproj" \
    -scheme App \
    -configuration Release \
    -destination "generic/platform=iOS" \
    -archivePath "${ARCHIVE_PATH}" \
    CODE_SIGNING_ALLOWED=NO \
    CODE_SIGNING_REQUIRED=NO \
    CODE_SIGN_IDENTITY="" \
    CODE_SIGN_STYLE=Manual \
    DEVELOPMENT_TEAM="" \
    PROVISIONING_PROFILE_SPECIFIER="" \
    AD_HOC_CODE_SIGNING_ALLOWED=NO

  APP_BUNDLE="${ARCHIVE_PATH}/Products/Applications/App.app"
  if [[ ! -d "${APP_BUNDLE}" ]]; then
    echo "Error: Expected compiled app bundle not found at ${APP_BUNDLE}" >&2
    exit 1
  fi
  if [[ ! -f "${APP_BUNDLE}/Info.plist" ]]; then
    echo "Error: Compiled App.app is missing Info.plist" >&2
    exit 1
  fi
  if [[ ! -f "${APP_BUNDLE}/public/index.html" ]]; then
    echo "Error: Compiled App.app is missing synced web bundle (public/index.html)" >&2
    exit 1
  fi

  UNSIGNED_IPA="${BUILD_DIR}/${UPDATE_LABEL}-unsigned.ipa"
  echo "==> Step 4/4: Packaging clean unsigned IPA -> ${UNSIGNED_IPA}..."
  PAYLOAD_DIR="${BUILD_DIR}/Payload"
  mkdir -p "${PAYLOAD_DIR}"
  cp -R "${APP_BUNDLE}" "${PAYLOAD_DIR}/App.app"

  # Ensure no leftover signature or provisioning artifacts interfere with sideloading tools
  rm -rf "${PAYLOAD_DIR}/App.app/_CodeSignature" "${PAYLOAD_DIR}/App.app/embedded.mobileprovision"

  (
    cd "${BUILD_DIR}"
    zip -qry "${UNSIGNED_IPA}" Payload
  )
  rm -rf "${PAYLOAD_DIR}"

  # Verify zip integrity and emit SHA-256 checksum
  unzip -tq "${UNSIGNED_IPA}"
  (
    cd "${BUILD_DIR}"
    shasum -a 256 "$(basename "${UNSIGNED_IPA}")" > "$(basename "${UNSIGNED_IPA}").sha256"
  )

  echo "Done! Unsigned IPA ready for sideloading:"
  ls -lh "${UNSIGNED_IPA}" "${UNSIGNED_IPA}.sha256"
  exit 0
fi

TEAM_ID="${APPLE_TEAM_ID:-}"
if [[ -z "${TEAM_ID}" ]]; then
  TEAM_ID="$(/usr/libexec/PlistBuddy -c 'Print :teamID' "${EXPORT_OPTIONS_SRC}" 2>/dev/null || true)"
fi

if [[ -z "${TEAM_ID}" || "${TEAM_ID}" == "YOUR_APPLE_TEAM_ID" ]]; then
  echo "Error: Set APPLE_TEAM_ID (or replace YOUR_APPLE_TEAM_ID in ios/App/ExportOptions.plist) for a signed .ipa," >&2
  echo "or run 'npm run ios:ipa:unsigned' to generate an unsigned IPA for sideloading." >&2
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

echo "==> Step 4/4: Exporting signed ${UPDATE_LABEL}.ipa..."
xcodebuild -exportArchive \
  -archivePath "${ARCHIVE_PATH}" \
  -exportOptionsPlist "${EXPORT_OPTIONS_RUNTIME}" \
  -exportPath "${EXPORT_DIR}" \
  -allowProvisioningUpdates

EXPORTED_IPA="$(find "${EXPORT_DIR}" -maxdepth 1 -name '*.ipa' | head -n 1 || true)"
if [[ -n "${EXPORTED_IPA}" && "${EXPORTED_IPA}" != "${EXPORT_DIR}/${UPDATE_LABEL}.ipa" ]]; then
  mv "${EXPORTED_IPA}" "${EXPORT_DIR}/${UPDATE_LABEL}.ipa"
fi

echo "Done! Signed IPA update exported inside: ${EXPORT_DIR}"
ls -lh "${EXPORT_DIR}"/*.ipa
