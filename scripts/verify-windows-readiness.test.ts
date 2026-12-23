import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const rel = (...parts: string[]) => path.join(ROOT, ...parts);

test('package.json has NeXus branding, Electron main entry, Windows portable scripts, and Electron dependencies', () => {
  const pkg = JSON.parse(fs.readFileSync(rel('package.json'), 'utf8'));
  assert.equal(pkg.name, 'nexus');
  assert.equal(pkg.nexusVersion, '3.0');
  assert.equal(pkg.version, '3.0.0');
  assert.equal(pkg.main, 'electron/main.cjs');
  assert.ok(pkg.devDependencies.electron, 'electron must be in devDependencies');
  assert.ok(pkg.devDependencies['electron-builder'], 'electron-builder must be in devDependencies');
  assert.ok(pkg.scripts['electron:build:web'], 'electron:build:web script must exist');
  assert.ok(pkg.scripts['electron:dev'], 'electron:dev script must exist');
  assert.ok(pkg.scripts['win:portable'], 'win:portable script must exist');
  assert.ok(pkg.scripts['win:installer'], 'win:installer script must exist');
  assert.ok(pkg.scripts['win:dist'], 'win:dist script must exist');
  assert.ok(pkg.scripts['win:update'], 'win:update script must exist');
  assert.ok(pkg.scripts['version:fix'], 'version:fix script must exist');
  assert.ok(pkg.scripts['version:feature'], 'version:feature script must exist');
});

test('Electron main and preload files exist, pass Node syntax check, enforce desktop security, and wire System Tray', () => {
  const mainPath = rel('electron/main.cjs');
  const preloadPath = rel('electron/preload.cjs');
  assert.ok(fs.existsSync(mainPath), 'electron/main.cjs must exist');
  assert.ok(fs.existsSync(preloadPath), 'electron/preload.cjs must exist');

  execFileSync('node', ['--check', mainPath]);
  execFileSync('node', ['--check', preloadPath]);

  const mainSrc = fs.readFileSync(mainPath, 'utf8');
  assert.match(mainSrc, /app\.setName\('NeXus'\)/);
  assert.match(mainSrc, /setAppUserModelId\('com\.nexus\.desktop'\)/);
  assert.match(mainSrc, /new Tray\(/);
  assert.match(mainSrc, /contextIsolation:\s*true/);
  assert.match(mainSrc, /nodeIntegration:\s*false/);
  assert.match(mainSrc, /sandbox:\s*true/);
  assert.match(mainSrc, /PORTABLE_EXECUTABLE_DIR/);
  assert.match(mainSrc, /setAlwaysOnTop/);
  assert.match(mainSrc, /requestSingleInstanceLock/);
  assert.match(mainSrc, /globalShortcut/);
  assert.match(mainSrc, /screen\.getAllDisplays/);
  assert.match(mainSrc, /frame:\s*false/);
  assert.match(mainSrc, /nexus:return-to-normal-mode/);
  assert.match(mainSrc, /nexus:sync-global-shortcuts/);
  assert.match(mainSrc, /nexus:open-quick-capture/);
  assert.match(mainSrc, /quickCapture=1/);

  const preloadSrc = fs.readFileSync(preloadPath, 'utf8');
  assert.match(preloadSrc, /contextBridge\.exposeInMainWorld\('nexusDesktop'/);
  assert.match(preloadSrc, /syncGlobalShortcuts/);
  assert.match(preloadSrc, /returnToNormalMode/);
  assert.match(preloadSrc, /openQuickCapture/);
});

test('Windows icon.ico contains all 7 required resolutions (16..256) and electron-builder.yml uses NeXus branding', () => {
  const icoPath = rel('build-resources/icon.ico');
  assert.ok(fs.existsSync(icoPath), 'build-resources/icon.ico must exist');
  const icoBuf = fs.readFileSync(icoPath);
  assert.equal(icoBuf.readUInt16LE(0), 0);
  assert.equal(icoBuf.readUInt16LE(2), 1);
  const count = icoBuf.readUInt16LE(4);
  assert.equal(count, 7, 'Windows .ico must contain 7 resolutions (16, 24, 32, 48, 64, 128, 256)');

  const sizes = new Set<number>();
  for (let i = 0; i < count; i++) {
    const w = icoBuf[6 + i * 16] || 256;
    sizes.add(w);
  }
  for (const requiredSize of [16, 24, 32, 48, 64, 128, 256]) {
    assert.ok(sizes.has(requiredSize), `icon.ico missing ${requiredSize}x${requiredSize} resolution`);
  }

  assert.ok(fs.existsSync(rel('build-resources/tray-icon.png')), 'tray-icon.png must exist');
  assert.ok(fs.existsSync(rel('src/assets/branding/nexus-logo.png')), 'canonical nexus-logo.png must exist');
  assert.ok(!fs.existsSync(rel('public/icon.svg')), 'legacy yellow iNotes icon.svg must be removed');

  const builderCfg = fs.readFileSync(rel('electron-builder.yml'), 'utf8');
  assert.match(builderCfg, /appId:\s*com\.nexus\.desktop/);
  assert.match(builderCfg, /productName:\s*NeXus/);
  assert.match(builderCfg, /target:\s*portable/);
  assert.match(builderCfg, /artifactName:\s*"NeXus 3\.0 Portable Update\.exe"/);
  assert.match(builderCfg, /artifactName:\s*"NeXus 3\.0 Update\.exe"/);
  assert.match(builderCfg, /guid:\s*"9f6b4e2a-5c1d-4a8e-9b7c-3d2e1f0a8c5b"/);
  assert.match(builderCfg, /deleteAppDataOnUninstall:\s*false/);
  assert.match(builderCfg, /differentialPackage:\s*true/);
  assert.match(builderCfg, /icon:\s*build-resources\/icon\.ico/);
  assert.match(builderCfg, /installerIcon:\s*build-resources\/icon\.ico/);
  assert.match(builderCfg, /uninstallerIcon:\s*build-resources\/icon\.ico/);
  assert.match(builderCfg, /shortcutName:\s*NeXus/);
});

test('Windows GitHub Actions workflow builds NeXus with clean npm install (no --legacy-peer-deps)', () => {
  const workflowPath = rel('.github/workflows/build-windows-exe.yml');
  assert.ok(fs.existsSync(workflowPath), '.github/workflows/build-windows-exe.yml must exist');
  const workflow = fs.readFileSync(workflowPath, 'utf8');
  assert.match(workflow, /runs-on:\s*windows-latest/);
  assert.match(workflow, /NeXus-Windows-/);
  assert.match(workflow, /run:\s*npm install/);
  assert.doesNotMatch(workflow, /--legacy-peer-deps/);
  assert.match(workflow, /win:portable/);
  assert.match(workflow, /release\/\*\.exe/);
});

test('No visible INotes branding remains in UI and PIN lock is off by default while localStorage keys stay intact', () => {
  const typesSrc = fs.readFileSync(rel('src/types/notes.ts'), 'utf8');
  assert.match(typesSrc, /pinLockEnabled:\s*false/);

  const localStoreSrc = fs.readFileSync(rel('src/lib/localStore.ts'), 'utf8');
  assert.match(localStoreSrc, /inotes_saved_notes_v1/, 'Existing saved notes key must remain intact');
  assert.match(localStoreSrc, /inotes_user_settings_v1/, 'Existing settings key must remain intact');

  const indexHtml = fs.readFileSync(rel('index.html'), 'utf8');
  assert.match(indexHtml, /<title>NeXus/);
  assert.doesNotMatch(indexHtml, /inotes/i);

  const exportUtils = fs.readFileSync(rel('src/lib/exportUtils.ts'), 'utf8');
  assert.match(exportUtils, /\|\|\s*'NeXus'/);
  assert.doesNotMatch(exportUtils, /inote/i);
});
