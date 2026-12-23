#!/usr/bin/env node
/**
 * NeXus Version & Retroactive Update Bumper
 *
 * Usage:
 *   npm run version:fix      -> Increments build by 1 (e.g. NeXus 2.2 -> NeXus 2.3)
 *   npm run version:feature  -> Increments version by 1 & resets build to 0 (e.g. NeXus 2.2 -> NeXus 3.0)
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const kind = process.argv[2];

if (kind !== 'fix' && kind !== 'feature') {
  console.error('Usage: node scripts/bump-version.mjs <fix|feature>');
  process.exit(1);
}

const pkgPath = path.join(ROOT, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

const currentStr = String(pkg.nexusVersion || pkg.version || '2.2');
const match = currentStr.match(/^(\d+)\.(\d+)/);
if (!match) {
  console.error(`Invalid current version format: ${currentStr}`);
  process.exit(1);
}

const currentVersion = Number(match[1]);
const currentBuild = Number(match[2]);

const nextVersion = kind === 'feature' ? currentVersion + 1 : currentVersion;
const nextBuild = kind === 'feature' ? 0 : currentBuild + 1;
const nextShort = `${nextVersion}.${nextBuild}`;
const nextSemVer = `${nextShort}.0`;
const nextLabel = `NeXus ${nextShort}`;
const nextIosBuildNumber = nextVersion * 100 + nextBuild;

// 1. Update package.json
pkg.version = nextSemVer;
pkg.nexusVersion = nextShort;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');

// 2. Update src/lib/appVersion.ts
const appVersionPath = path.join(ROOT, 'src/lib/appVersion.ts');
let appVersionSrc = fs.readFileSync(appVersionPath, 'utf8');
appVersionSrc = appVersionSrc
  .replace(/export const APP_VERSION_MAJOR = \d+;/, `export const APP_VERSION_MAJOR = ${nextVersion};`)
  .replace(/export const APP_VERSION_BUILD = \d+;/, `export const APP_VERSION_BUILD = ${nextBuild};`);
fs.writeFileSync(appVersionPath, appVersionSrc, 'utf8');

// 3. Update electron-builder.yml artifact names for retroactive updates
const builderPath = path.join(ROOT, 'electron-builder.yml');
let builderSrc = fs.readFileSync(builderPath, 'utf8');
builderSrc = builderSrc
  .replace(
    /artifactName:\s*"NeXus [0-9]+\.[0-9]+ Portable Update\.exe"/,
    `artifactName: "${nextLabel} Portable Update.exe"`
  )
  .replace(
    /artifactName:\s*"NeXus [0-9]+\.[0-9]+ Update\.exe"/,
    `artifactName: "${nextLabel} Update.exe"`
  );
fs.writeFileSync(builderPath, builderSrc, 'utf8');

// 4. Update iOS Xcode project MARKETING_VERSION and CURRENT_PROJECT_VERSION
const pbxprojPath = path.join(ROOT, 'ios/App/App.xcodeproj/project.pbxproj');
if (fs.existsSync(pbxprojPath)) {
  let pbx = fs.readFileSync(pbxprojPath, 'utf8');
  pbx = pbx
    .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${nextShort};`)
    .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${nextIosBuildNumber};`);
  fs.writeFileSync(pbxprojPath, pbx, 'utf8');
}

console.log(`Updated NeXus version (${kind}): NeXus ${currentVersion}.${currentBuild} -> ${nextLabel} (semver ${nextSemVer})`);
