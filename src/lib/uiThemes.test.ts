import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HYPERLINK_ROYAL_PURPLE,
  UI_THEMES,
  UI_THEME_FAMILY_LIST,
  resolveUITheme,
  type UIThemeTokens,
} from './uiThemes';
import { PAPER_THEMES } from '../types/notes';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  assert.equal(clean.length, 6, `Expected 6-digit hex color, got ${hex}`);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function isPurpleHue(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max - min < 28) return false; // neutral grey/white/black
  // Purple/violet has elevated blue and red relative to green
  return b > g + 24 && r > g + 16;
}

const ALL_THEMES: UIThemeTokens[] = UI_THEME_FAMILY_LIST.flatMap((fam) => [
  fam.light,
  fam.dark,
]);

test('provides exactly 3 theme families with Light and Dark variants (6 schemes total)', () => {
  assert.equal(UI_THEME_FAMILY_LIST.length, 3);
  assert.equal(Object.keys(UI_THEMES).length, 3);
  assert.equal(ALL_THEMES.length, 6);

  const lightThemes = ALL_THEMES.filter((t) => t.mode === 'light');
  const darkThemes = ALL_THEMES.filter((t) => t.mode === 'dark');
  assert.equal(lightThemes.length, 3);
  assert.equal(darkThemes.length, 3);
});

test('light theme backgrounds are strictly White, Light Grey, or Medium Grey', () => {
  const allowedLightNames = new Set(['White', 'Light Grey', 'Medium Grey']);
  const lightThemes = UI_THEME_FAMILY_LIST.map((f) => f.light);

  for (const theme of lightThemes) {
    assert.ok(
      allowedLightNames.has(theme.backgroundName),
      `Unexpected light background name: ${theme.backgroundName}`
    );
    const [r, g, b] = hexToRgb(theme.bgWorkspace);
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    assert.ok(
      spread <= 16,
      `${theme.name} light background ${theme.bgWorkspace} must be neutral white/grey`
    );
    const lum = relativeLuminance(theme.bgWorkspace);
    assert.ok(
      lum >= 0.65 && lum <= 1.0,
      `${theme.name} light background luminance ${lum} should be white to medium grey`
    );
  }
});

test('dark theme backgrounds are strictly Black, Gunmetal, or Charcoal', () => {
  const allowedDarkNames = new Set(['Black', 'Gunmetal', 'Charcoal']);
  const darkThemes = UI_THEME_FAMILY_LIST.map((f) => f.dark);

  for (const theme of darkThemes) {
    assert.ok(
      allowedDarkNames.has(theme.backgroundName),
      `Unexpected dark background name: ${theme.backgroundName}`
    );
    const [r, g, b] = hexToRgb(theme.bgWorkspace);
    const spread = Math.max(r, g, b) - Math.min(r, g, b);
    assert.ok(
      spread <= 20,
      `${theme.name} dark background ${theme.bgWorkspace} must be black, gunmetal, or charcoal`
    );
    const lum = relativeLuminance(theme.bgWorkspace);
    assert.ok(
      lum <= 0.04,
      `${theme.name} dark background luminance ${lum} must stay deep black/gunmetal/charcoal`
    );
  }
});

test('hyperlinks are always Royal Purple and that color is never used in any theme text colorings', () => {
  assert.equal(HYPERLINK_ROYAL_PURPLE.toUpperCase(), '#834DD8');
  assert.ok(isPurpleHue(HYPERLINK_ROYAL_PURPLE));

  for (const theme of ALL_THEMES) {
    const textColors = [
      theme.textPrimary,
      theme.textInactive,
      theme.textMuted,
      theme.textActive,
      theme.accentBg,
      theme.accentFg,
      theme.borderActive,
    ];
    for (const color of textColors) {
      assert.notEqual(
        color.toUpperCase(),
        HYPERLINK_ROYAL_PURPLE.toUpperCase(),
        `Royal Purple hyperlink color must never appear in ${theme.name} (${theme.mode})`
      );
      assert.equal(
        isPurpleHue(color),
        false,
        `Purple/violet text color ${color} is reserved for hyperlinks, found in ${theme.name} (${theme.mode})`
      );
    }
  }
});

test('every theme contrasts active areas distinctly from inactive areas and syncs workspace paper', () => {
  for (const theme of ALL_THEMES) {
    assert.notEqual(theme.bgActiveSoft.toUpperCase(), theme.bgInactive.toUpperCase());
    assert.notEqual(theme.accentBg.toUpperCase(), theme.bgInactive.toUpperCase());
    assert.notEqual(theme.textActive.toUpperCase(), theme.textInactive.toUpperCase());
    assert.notEqual(theme.borderActive.toUpperCase(), theme.border.toUpperCase());

    const paper = PAPER_THEMES[theme.matchedPaperColor];
    assert.ok(paper, `Theme ${theme.name} matchedPaperColor must exist in PAPER_THEMES`);
    assert.equal(
      paper.isDark,
      theme.mode === 'dark',
      `Matched paper for ${theme.name} (${theme.mode}) should match light/dark polarity`
    );
  }

  assert.equal(resolveUITheme('cobalt', 'dark').backgroundName, 'Black');
  assert.equal(resolveUITheme('emerald', 'dark').backgroundName, 'Gunmetal');
  assert.equal(resolveUITheme('amber', 'dark').backgroundName, 'Charcoal');
  assert.equal(resolveUITheme('cobalt', 'light').backgroundName, 'White');
  assert.equal(resolveUITheme('emerald', 'light').backgroundName, 'Light Grey');
  assert.equal(resolveUITheme('amber', 'light').backgroundName, 'Medium Grey');
});
