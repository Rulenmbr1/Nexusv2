import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  APP_VERSION,
  APP_VERSION_BUILD,
  APP_VERSION_LABEL,
  APP_VERSION_MAJOR,
  computeNextNeXusVersion,
  formatNeXusUpdateFilename,
  formatNeXusVersion,
  toSemVer,
} from './appVersion';

const ROOT = process.cwd();
const rel = (...parts: string[]) => path.join(ROOT, ...parts);

test('Current NeXus release is labeled NeXus 3.0', () => {
  assert.equal(APP_VERSION_MAJOR, 3);
  assert.equal(APP_VERSION_BUILD, 0);
  assert.equal(APP_VERSION, '3.0');
  assert.equal(APP_VERSION_LABEL, 'NeXus 3.0');
  assert.equal(formatNeXusVersion({ version: 3, build: 0 }), 'NeXus 3.0');
  assert.equal(toSemVer({ version: 3, build: 0 }), '3.0.0');
});

test('Fix updates increment build by 1 without changing version', () => {
  const next1 = computeNextNeXusVersion({ version: 3, build: 0 }, 'fix');
  assert.deepEqual(next1, { version: 3, build: 1 });
  assert.equal(formatNeXusVersion(next1), 'NeXus 3.1');

  const next2 = computeNextNeXusVersion(next1, 'fix');
  assert.deepEqual(next2, { version: 3, build: 2 });
  assert.equal(formatNeXusVersion(next2), 'NeXus 3.2');
});

test('Feature updates increment version by 1 and reset build to 0', () => {
  const next1 = computeNextNeXusVersion({ version: 2, build: 2 }, 'feature');
  assert.deepEqual(next1, { version: 3, build: 0 });
  assert.equal(formatNeXusVersion(next1), 'NeXus 3.0');
  assert.equal(toSemVer(next1), '3.0.0');

  const next2 = computeNextNeXusVersion({ version: 3, build: 5 }, 'feature');
  assert.deepEqual(next2, { version: 4, build: 0 });
  assert.equal(formatNeXusVersion(next2), 'NeXus 4.0');
});

test('Retroactive update artifact filenames use NeXus [Version.build] Update format', () => {
  const v = { version: 3, build: 0 };
  assert.equal(formatNeXusUpdateFilename(v, 'windows-installer'), 'NeXus 3.0 Update.exe');
  assert.equal(formatNeXusUpdateFilename(v, 'windows-portable'), 'NeXus 3.0 Portable Update.exe');
  assert.equal(formatNeXusUpdateFilename(v, 'ios-unsigned'), 'NeXus 3.0 Update-unsigned.ipa');
  assert.equal(formatNeXusUpdateFilename(v, 'ios-signed'), 'NeXus 3.0 Update.ipa');
});

test('package.json, electron-builder.yml, iOS project, and bump-version.mjs stay synchronized on 3.0', () => {
  const pkg = JSON.parse(fs.readFileSync(rel('package.json'), 'utf8'));
  assert.equal(pkg.nexusVersion, APP_VERSION);
  assert.equal(pkg.version, toSemVer({ version: APP_VERSION_MAJOR, build: APP_VERSION_BUILD }));

  const builderCfg = fs.readFileSync(rel('electron-builder.yml'), 'utf8');
  assert.ok(builderCfg.includes(`"${APP_VERSION_LABEL} Update.exe"`));
  assert.ok(builderCfg.includes(`"${APP_VERSION_LABEL} Portable Update.exe"`));

  const pbxproj = fs.readFileSync(rel('ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
  assert.ok(pbxproj.includes(`MARKETING_VERSION = ${APP_VERSION};`));

  const bumperPath = rel('scripts/bump-version.mjs');
  assert.ok(fs.existsSync(bumperPath));
  execFileSync('node', ['--check', bumperPath]);
});
