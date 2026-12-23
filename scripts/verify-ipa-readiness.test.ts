import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const rel = (...parts: string[]) => path.join(ROOT, ...parts);

function readPngHeader(filePath: string) {
  const buf = fs.readFileSync(filePath);
  const sig = buf.subarray(0, 8).toString('hex');
  assert.equal(sig, '89504e470d0a1a0a', `${filePath} must be a valid PNG file`);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bitDepth: buf[24],
    colorType: buf[25],
  };
}

test('Capacitor config and package.json iOS scripts are configured', () => {
  const capConfig = fs.readFileSync(rel('capacitor.config.ts'), 'utf8');
  assert.match(capConfig, /appId:\s*['"]com\.inotes\.app['"]/);
  assert.match(capConfig, /appName:\s*['"]NeXus['"]/);
  assert.match(capConfig, /webDir:\s*['"]dist['"]/);

  const pkg = JSON.parse(fs.readFileSync(rel('package.json'), 'utf8'));
  assert.ok(pkg.dependencies['@capacitor/core'], '@capacitor/core must be installed');
  assert.ok(pkg.dependencies['@capacitor/cli'], '@capacitor/cli must be installed');
  assert.ok(pkg.dependencies['@capacitor/ios'], '@capacitor/ios must be installed');
  assert.equal(pkg.scripts['ios:build:web'], 'node scripts/build-ios-web.mjs');
  assert.equal(pkg.scripts['ios:sync'], 'npm run ios:build:web && npx cap sync ios');
  assert.equal(pkg.scripts['ios:open'], 'npx cap open ios');
  assert.equal(pkg.scripts['ios:ipa'], 'bash scripts/build-ipa.sh');
  assert.equal(pkg.scripts['ios:ipa:unsigned'], 'bash scripts/build-ipa.sh --unsigned');
});

test('Native Xcode project, Swift sources, SPM package, storyboards, and shared scheme exist', () => {
  const requiredPaths = [
    'ios/App/App.xcodeproj/project.pbxproj',
    'ios/App/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme',
    'ios/App/CapApp-SPM/Package.swift',
    'ios/App/App/AppDelegate.swift',
    'ios/App/App/SceneDelegate.swift',
    'ios/App/App/BiometricAuthPlugin.swift',
    'ios/App/App/BridgeViewController.swift',
    'ios/App/App/Base.lproj/Main.storyboard',
    'ios/App/App/Base.lproj/LaunchScreen.storyboard',
    'ios/App/App/capacitor.config.json',
    'ios/App/App/public/index.html',
  ];

  for (const p of requiredPaths) {
    assert.ok(fs.existsSync(rel(p)), `Missing required iOS project file: ${p}`);
  }

  const pkg = JSON.parse(fs.readFileSync(rel('package.json'), 'utf8'));
  const expectedMarketingVersion = String(pkg.nexusVersion || '2.2').replace(/\./g, '\\.');
  const pbxproj = fs.readFileSync(rel('ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
  assert.match(pbxproj, /PRODUCT_BUNDLE_IDENTIFIER\s*=\s*com\.inotes\.app;/);
  assert.match(pbxproj, new RegExp(`MARKETING_VERSION\\s*=\\s*${expectedMarketingVersion};`));
  assert.match(pbxproj, /PrivacyInfo\.xcprivacy in Resources/);
  assert.match(pbxproj, /BiometricAuthPlugin\.swift in Sources/);
  assert.match(pbxproj, /BridgeViewController\.swift in Sources/);
  assert.match(pbxproj, /CapApp-SPM/);

  const sceneDelegate = fs.readFileSync(rel('ios/App/App/SceneDelegate.swift'), 'utf8');
  assert.match(sceneDelegate, /BridgeViewController\(\)/);
  const pluginSwift = fs.readFileSync(rel('ios/App/App/BiometricAuthPlugin.swift'), 'utf8');
  assert.match(pluginSwift, /import LocalAuthentication/);
  assert.match(pluginSwift, /jsName = "BiometricAuth"/);
});

test('Info.plist, PrivacyInfo.xcprivacy, and ExportOptions.plist are valid Apple plists with required keys', () => {
  const plistFiles = [
    'ios/App/App/Info.plist',
    'ios/App/App/PrivacyInfo.xcprivacy',
    'ios/App/ExportOptions.plist',
  ];

  for (const file of plistFiles) {
    assert.ok(fs.existsSync(rel(file)), `Missing plist: ${file}`);
    // Parse with Python plistlib to ensure strict Apple XML plist compliance
    execFileSync('python3', [
      '-c',
      `import plistlib; plistlib.load(open(${JSON.stringify(rel(file))}, 'rb'))`,
    ]);
  }

  const infoPlist = fs.readFileSync(rel('ios/App/App/Info.plist'), 'utf8');
  for (const key of [
    'CFBundleDisplayName',
    'CFBundleShortVersionString',
    'CFBundleVersion',
    'ITSAppUsesNonExemptEncryption',
    'NSFaceIDUsageDescription',
    'NSPhotoLibraryUsageDescription',
    'NSPhotoLibraryAddUsageDescription',
    'NSCameraUsageDescription',
    'UILaunchStoryboardName',
    'UIRequiresFullScreen',
    'arm64',
  ]) {
    assert.ok(infoPlist.includes(key), `Info.plist must include ${key}`);
  }

  const privacyManifest = fs.readFileSync(rel('ios/App/App/PrivacyInfo.xcprivacy'), 'utf8');
  for (const key of [
    'NSPrivacyTracking',
    'NSPrivacyCollectedDataTypes',
    'NSPrivacyAccessedAPICategoryUserDefaults',
    'CA92.1',
    'NSPrivacyAccessedAPICategoryFileTimestamp',
    'C617.1',
    'NSPrivacyAccessedAPICategorySystemBootTime',
    '35F9.1',
    'NSPrivacyAccessedAPICategoryDiskSpace',
    'E174.1',
  ]) {
    assert.ok(privacyManifest.includes(key), `PrivacyInfo.xcprivacy must declare ${key}`);
  }

  const exportOptions = fs.readFileSync(rel('ios/App/ExportOptions.plist'), 'utf8');
  assert.ok(exportOptions.includes('<key>method</key>'));
  assert.ok(exportOptions.includes('<key>signingStyle</key>'));
  assert.ok(exportOptions.includes('<key>teamID</key>'));
});

test('AppIcon is 1024x1024 opaque RGB PNG (no alpha channel) and Splash assets are present', () => {
  const appIconPath = rel('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
  const iconHeader = readPngHeader(appIconPath);
  assert.equal(iconHeader.width, 1024, 'AppIcon width must be 1024px');
  assert.equal(iconHeader.height, 1024, 'AppIcon height must be 1024px');
  assert.equal(
    iconHeader.colorType,
    2,
    'AppIcon must use PNG colorType 2 (opaque RGB without alpha channel) for App Store acceptance'
  );

  for (const filename of [
    'splash-2732x2732.png',
    'splash-2732x2732-1.png',
    'splash-2732x2732-2.png',
  ]) {
    const splashHeader = readPngHeader(
      rel('ios/App/App/Assets.xcassets/Splash.imageset', filename)
    );
    assert.equal(splashHeader.width, 2732);
    assert.equal(splashHeader.height, 2732);
    assert.equal(splashHeader.colorType, 2);
  }
});

test('IPA build script, native iOS web builder, and macOS GitHub Actions workflow are configured for unsigned IPA builds', () => {
  const webBuilderPath = rel('scripts/build-ios-web.mjs');
  assert.ok(fs.existsSync(webBuilderPath), 'scripts/build-ios-web.mjs must exist');
  execFileSync('node', ['--check', webBuilderPath]);

  const scriptPath = rel('scripts/build-ipa.sh');
  assert.ok(fs.existsSync(scriptPath), 'scripts/build-ipa.sh must exist');
  execFileSync('bash', ['-n', scriptPath]);

  const scriptSrc = fs.readFileSync(scriptPath, 'utf8');
  assert.match(scriptSrc, /CODE_SIGNING_ALLOWED=NO/);
  assert.match(scriptSrc, /CODE_SIGNING_REQUIRED=NO/);
  assert.match(scriptSrc, /CODE_SIGN_STYLE=Manual/);
  assert.match(scriptSrc, /DEVELOPMENT_TEAM=""/);
  assert.match(scriptSrc, /_CodeSignature/);
  assert.match(scriptSrc, /zip -qry/);
  assert.match(scriptSrc, /shasum -a 256/);

  // Native iOS synced public bundle should not include PWA service worker files
  assert.ok(!fs.existsSync(rel('ios/App/App/public/sw.js')), 'Native iOS bundle should omit sw.js');
  assert.ok(!fs.existsSync(rel('ios/App/App/public/registerSW.js')), 'Native iOS bundle should omit registerSW.js');

  const workflowPath = rel('.github/workflows/build-ios-ipa.yml');
  assert.ok(fs.existsSync(workflowPath), '.github/workflows/build-ios-ipa.yml must exist');
  const workflow = fs.readFileSync(workflowPath, 'utf8');
  assert.match(workflow, /runs-on:\s*macos-/);
  assert.doesNotMatch(workflow, /cache:\s*['"]npm['"]/, 'Workflow must not require package-lock.json for setup-node cache');
  assert.doesNotMatch(workflow, /--legacy-peer-deps/, 'Workflow should use clean npm install without --legacy-peer-deps');
  assert.match(workflow, /npm install/);
  assert.match(workflow, /npm run ios:ipa:unsigned/);
  assert.match(workflow, /Payload\/App\.app\/Info\.plist/);
  assert.match(workflow, /upload-artifact/);
});
