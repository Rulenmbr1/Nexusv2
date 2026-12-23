import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SHORTCUTS,
  PROTECTED_EDITING_COMBOS,
  buildGlobalShortcutPayload,
  formatComboForDisplay,
  matchAppShortcutEvent,
  normalizeShortcutCombo,
  resolveShortcuts,
  toElectronAccelerator,
  validateShortcutAssignment,
} from './shortcuts';
import { DEFAULT_USER_SETTINGS } from '../types/notes';

test('Registry defines all 20 required NeXus shortcuts with expected defaults and scopes', () => {
  assert.equal(DEFAULT_SHORTCUTS.length, 20);

  const byId = Object.fromEntries(DEFAULT_SHORTCUTS.map((s) => [s.id, s]));
  assert.equal(byId.newNote.defaultCombo, 'Ctrl+Alt+N');
  assert.equal(byId.toggleStickyMode.defaultCombo, 'Ctrl+Alt+S');
  assert.equal(byId.togglePinSticky.defaultCombo, 'Ctrl+Alt+P');
  assert.equal(byId.focusMainWindow.defaultCombo, 'Ctrl+Alt+M');
  assert.equal(byId.focusMainWindow.scope, 'global');
  assert.equal(byId.toggleFocusMode.defaultCombo, 'Ctrl+Alt+F');
  assert.equal(byId.closeStickyWindow.defaultCombo, 'Ctrl+Alt+W');
  assert.equal(byId.nextPage.defaultCombo, 'Ctrl+Alt+ArrowRight');
  assert.equal(byId.prevPage.defaultCombo, 'Ctrl+Alt+ArrowLeft');
  assert.equal(byId.firstPage.defaultCombo, 'Ctrl+Alt+ArrowUp');
  assert.equal(byId.lastPage.defaultCombo, 'Ctrl+Alt+ArrowDown');
  assert.equal(byId.addPage.defaultCombo, 'Ctrl+Alt+A');
  assert.equal(byId.aiInsertTrigger.defaultCombo, 'Ctrl+Alt+Q');
  assert.equal(byId.aiExecuteCommand.defaultCombo, 'Ctrl+Alt+Enter');
  assert.equal(byId.aiConnectionStatus.defaultCombo, 'Ctrl+Alt+L');
  assert.equal(byId.openSettings.defaultCombo, 'Ctrl+Alt+Comma');
  assert.equal(byId.openHelp.defaultCombo, 'Ctrl+Alt+H');
  assert.equal(byId.toggleSidebar.defaultCombo, 'Ctrl+Alt+B');
  assert.equal(byId.openThemeEditor.defaultCombo, 'Ctrl+Alt+T');
  assert.equal(byId.navigateBack.defaultCombo, 'Ctrl+Backspace');
  assert.equal(byId.navigateBack.suppressInTextEditors, true);
  assert.equal(byId.globalQuickCapture.defaultCombo, 'Ctrl+Alt+Space');
  assert.equal(byId.globalQuickCapture.scope, 'global');
});

test('Combo normalization, display formatting, and Electron accelerator conversion work cleanly', () => {
  assert.equal(normalizeShortcutCombo('alt + ctrl + n'), 'Ctrl+Alt+N');
  assert.equal(normalizeShortcutCombo('Control+Alt+,'), 'Ctrl+Alt+Comma');
  assert.equal(normalizeShortcutCombo('ctrl+alt+ '), 'Ctrl+Alt+Space');
  assert.equal(formatComboForDisplay('Ctrl+Alt+ArrowRight'), 'Ctrl + Alt + Right Arrow');
  assert.equal(toElectronAccelerator('Ctrl+Alt+Space'), 'Control+Alt+Space');
  assert.equal(toElectronAccelerator('Ctrl+Alt+Comma'), 'Control+Alt+,');
  assert.equal(toElectronAccelerator('Ctrl+Alt+ArrowLeft'), 'Control+Alt+Left');
});

test('Validation blocks protected standard editing combos, duplicate NeXus bindings, and flags Windows reserved keys', () => {
  const resolved = resolveShortcuts({});

  for (const combo of Object.keys(PROTECTED_EDITING_COMBOS)) {
    const check = validateShortcutAssignment('newNote', combo, resolved);
    assert.equal(check.ok, false, `${combo} must be protected`);
    assert.ok(check.protectedEditorConflict);
  }

  const dup = validateShortcutAssignment('newNote', 'Ctrl+Alt+S', resolved);
  assert.equal(dup.ok, false);
  assert.equal(dup.duplicateWith?.id, 'toggleStickyMode');

  const noMod = validateShortcutAssignment('newNote', 'K', resolved);
  assert.equal(noMod.ok, false);
  assert.ok(noMod.validationError);

  const winWarn = validateShortcutAssignment('newNote', 'Alt+F4', resolved);
  assert.equal(winWarn.ok, true);
  assert.ok(winWarn.windowsWarning);

  const valid = validateShortcutAssignment('newNote', 'Ctrl+Shift+N', resolved);
  assert.equal(valid.ok, true);
  assert.equal(valid.windowsWarning, undefined);
});

test('Ctrl+Backspace is suppressed inside text editors and active outside text editors', () => {
  const settings = { ...DEFAULT_USER_SETTINGS };
  const textareaTarget = { tagName: 'TEXTAREA' } as unknown as EventTarget;
  const inputTarget = { tagName: 'INPUT', type: 'text' } as unknown as EventTarget;
  const buttonTarget = { tagName: 'BUTTON' } as unknown as EventTarget;

  const baseEvent = {
    key: 'Backspace',
    code: 'Backspace',
    ctrlKey: true,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    repeat: false,
  };

  assert.equal(matchAppShortcutEvent({ ...baseEvent, target: textareaTarget }, settings), null);
  assert.equal(matchAppShortcutEvent({ ...baseEvent, target: inputTarget }, settings), null);

  const matched = matchAppShortcutEvent({ ...baseEvent, target: buttonTarget }, settings);
  assert.equal(matched?.id, 'navigateBack');
});

test('Recording mode, disabled shortcuts, and protected editing keys are never intercepted', () => {
  const settings = {
    ...DEFAULT_USER_SETTINGS,
    shortcutOverrides: {
      newNote: { combo: 'Ctrl+Alt+N', enabled: false },
    },
  };

  const disabledMatch = matchAppShortcutEvent(
    {
      key: 'n',
      code: 'KeyN',
      ctrlKey: true,
      altKey: true,
      shiftKey: false,
      metaKey: false,
      repeat: false,
      target: null,
    },
    settings
  );
  assert.equal(disabledMatch, null);

  const recordingMatch = matchAppShortcutEvent(
    {
      key: 's',
      code: 'KeyS',
      ctrlKey: true,
      altKey: true,
      shiftKey: false,
      metaKey: false,
      repeat: false,
      target: null,
    },
    DEFAULT_USER_SETTINGS,
    { isRecordingShortcut: true }
  );
  assert.equal(recordingMatch, null);

  const copyMatch = matchAppShortcutEvent(
    {
      key: 'c',
      code: 'KeyC',
      ctrlKey: true,
      altKey: false,
      shiftKey: false,
      metaKey: false,
      repeat: false,
      target: null,
    },
    DEFAULT_USER_SETTINGS
  );
  assert.equal(copyMatch, null);
});

test('buildGlobalShortcutPayload emits only enabled global shortcuts and respects master toggles', () => {
  const defaultPayload = buildGlobalShortcutPayload(DEFAULT_USER_SETTINGS);
  assert.deepEqual(
    defaultPayload.map((p) => [p.id, p.accelerator]),
    [
      ['focusMainWindow', 'Control+Alt+M'],
      ['globalQuickCapture', 'Control+Alt+Space'],
    ]
  );

  const quickCaptureOff = buildGlobalShortcutPayload({
    ...DEFAULT_USER_SETTINGS,
    quickCaptureEnabled: false,
  });
  assert.deepEqual(
    quickCaptureOff.map((p) => p.id),
    ['focusMainWindow']
  );

  const allOff = buildGlobalShortcutPayload({
    ...DEFAULT_USER_SETTINGS,
    globalShortcutsEnabled: false,
  });
  assert.deepEqual(allOff, []);
});
