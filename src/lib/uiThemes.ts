import type { PaperColorId } from '../types/notes';

export type UIThemeFamilyId = 'cobalt' | 'emerald' | 'amber';
export type UIThemeMode = 'light' | 'dark';

/**
 * Exclusive Royal Purple reserved strictly for hyperlinks across every Light and Dark theme.
 * Must NEVER be reused for any theme's primary, secondary, muted, active, or inactive text color.
 */
export const HYPERLINK_ROYAL_PURPLE = '#834DD8';

export interface UIThemeTokens {
  family: UIThemeFamilyId;
  mode: UIThemeMode;
  name: string;
  modeLabel: string;
  backgroundName: string;
  /** Primary workspace canvas / desk background */
  bgWorkspace: string;
  /** Elevated main panel surface (header, modal, active cards) */
  bgSurface: string;
  /** Recessed inactive area surface (inactive tabs, inputs, inactive list chrome) */
  bgInactive: string;
  /** Subtle hover surface for inactive items */
  bgHover: string;
  /** Contrasting background for active / selected list items and highlighted regions */
  bgActiveSoft: string;
  /** High-contrast solid accent background for primary actions, active toggles, active dock pills */
  accentBg: string;
  /** Hover state of primary solid accent */
  accentBgHover: string;
  /** Text rendered on top of accentBg */
  accentFg: string;
  /** Primary body/heading text */
  textPrimary: string;
  /** Inactive tab/nav/secondary text */
  textInactive: string;
  /** Quiet metadata / helper text */
  textMuted: string;
  /** Contrasting accent text for active states (tabs, sticky badge, active nav) */
  textActive: string;
  /** Structural hairline border */
  border: string;
  /** Contrasting border around active/focused surfaces */
  borderActive: string;
  /** Subtle desk dot grid pattern color for Sticky Mode workspace */
  deskDot: string;
  /** Default customizable note paper color applied when switching to this theme */
  matchedPaperColor: PaperColorId;
  /** Swatch preview colors shown in Settings theme selector */
  previewSwatches: [string, string, string];
}

export interface UIThemeFamilyMeta {
  id: UIThemeFamilyId;
  label: string;
  description: string;
  light: UIThemeTokens;
  dark: UIThemeTokens;
}

export const UI_THEMES: Record<UIThemeFamilyId, UIThemeFamilyMeta> = {
  cobalt: {
    id: 'cobalt',
    label: 'Cobalt Forge',
    description: 'Pure White light mode & Obsidian Black dark mode with Cobalt Blue active contrast.',
    light: {
      family: 'cobalt',
      mode: 'light',
      name: 'Cobalt Forge',
      modeLabel: 'Light · Pure White',
      backgroundName: 'White',
      bgWorkspace: '#FFFFFF',
      bgSurface: '#FFFFFF',
      bgInactive: '#F1F5F9',
      bgHover: '#E8EEF5',
      bgActiveSoft: '#DBEAFE',
      accentBg: '#1D4ED8',
      accentBgHover: '#1E40AF',
      accentFg: '#FFFFFF',
      textPrimary: '#0F172A',
      textInactive: '#475569',
      textMuted: '#64748B',
      textActive: '#1D4ED8',
      border: '#CBD5E1',
      borderActive: '#2563EB',
      deskDot: 'rgba(15, 23, 42, 0.11)',
      matchedPaperColor: 'ivory',
      previewSwatches: ['#FFFFFF', '#1D4ED8', '#F1F5F9'],
    },
    dark: {
      family: 'cobalt',
      mode: 'dark',
      name: 'Cobalt Forge',
      modeLabel: 'Dark · Black',
      backgroundName: 'Black',
      bgWorkspace: '#0B0D10',
      bgSurface: '#13171E',
      bgInactive: '#1A2029',
      bgHover: '#222A36',
      bgActiveSoft: '#0E2A47',
      accentBg: '#0284C7',
      accentBgHover: '#0369A1',
      accentFg: '#FFFFFF',
      textPrimary: '#F8FAFC',
      textInactive: '#94A3B8',
      textMuted: '#64748B',
      textActive: '#38BDF8',
      border: '#273140',
      borderActive: '#38BDF8',
      deskDot: 'rgba(148, 163, 184, 0.14)',
      matchedPaperColor: 'charcoal',
      previewSwatches: ['#0B0D10', '#38BDF8', '#1A2029'],
    },
  },

  emerald: {
    id: 'emerald',
    label: 'Emerald Steel',
    description: 'Light Grey light mode & Gunmetal dark mode with crisp Emerald active contrast.',
    light: {
      family: 'emerald',
      mode: 'light',
      name: 'Emerald Steel',
      modeLabel: 'Light · Light Grey',
      backgroundName: 'Light Grey',
      bgWorkspace: '#E9ECEF',
      bgSurface: '#F8F9FA',
      bgInactive: '#DCE1E6',
      bgHover: '#D2D8DF',
      bgActiveSoft: '#D1FAE5',
      accentBg: '#047857',
      accentBgHover: '#065F46',
      accentFg: '#FFFFFF',
      textPrimary: '#111827',
      textInactive: '#4B5563',
      textMuted: '#6B7280',
      textActive: '#047857',
      border: '#C5CCD4',
      borderActive: '#059669',
      deskDot: 'rgba(17, 24, 39, 0.11)',
      matchedPaperColor: 'mint',
      previewSwatches: ['#E9ECEF', '#047857', '#DCE1E6'],
    },
    dark: {
      family: 'emerald',
      mode: 'dark',
      name: 'Emerald Steel',
      modeLabel: 'Dark · Gunmetal',
      backgroundName: 'Gunmetal',
      bgWorkspace: '#1F272E',
      bgSurface: '#27313A',
      bgInactive: '#181F25',
      bgHover: '#303C47',
      bgActiveSoft: '#113A31',
      accentBg: '#059669',
      accentBgHover: '#047857',
      accentFg: '#FFFFFF',
      textPrimary: '#F1F5F9',
      textInactive: '#9AA8B5',
      textMuted: '#748494',
      textActive: '#34D399',
      border: '#374552',
      borderActive: '#34D399',
      deskDot: 'rgba(203, 213, 225, 0.12)',
      matchedPaperColor: 'charcoal',
      previewSwatches: ['#1F272E', '#34D399', '#27313A'],
    },
  },

  amber: {
    id: 'amber',
    label: 'Amber Slate',
    description: 'Medium Grey light mode & Charcoal dark mode with warm Amber active contrast.',
    light: {
      family: 'amber',
      mode: 'light',
      name: 'Amber Slate',
      modeLabel: 'Light · Medium Grey',
      backgroundName: 'Medium Grey',
      bgWorkspace: '#D6D9DF',
      bgSurface: '#ECEEF1',
      bgInactive: '#C8CCD4',
      bgHover: '#BEC3CC',
      bgActiveSoft: '#FEF3C7',
      accentBg: '#B45309',
      accentBgHover: '#92400E',
      accentFg: '#FFFFFF',
      textPrimary: '#181A1F',
      textInactive: '#3F444E',
      textMuted: '#5A606D',
      textActive: '#B45309',
      border: '#B4B9C3',
      borderActive: '#D97706',
      deskDot: 'rgba(24, 26, 31, 0.12)',
      matchedPaperColor: 'butter',
      previewSwatches: ['#D6D9DF', '#B45309', '#C8CCD4'],
    },
    dark: {
      family: 'amber',
      mode: 'dark',
      name: 'Amber Slate',
      modeLabel: 'Dark · Charcoal',
      backgroundName: 'Charcoal',
      bgWorkspace: '#26282B',
      bgSurface: '#2F3236',
      bgInactive: '#1E2023',
      bgHover: '#383C41',
      bgActiveSoft: '#3D2E14',
      accentBg: '#D97706',
      accentBgHover: '#B45309',
      accentFg: '#FFFFFF',
      textPrimary: '#F3F4F6',
      textInactive: '#A1A6AE',
      textMuted: '#787E88',
      textActive: '#FBBF24',
      border: '#3E4248',
      borderActive: '#FBBF24',
      deskDot: 'rgba(229, 231, 235, 0.11)',
      matchedPaperColor: 'charcoal',
      previewSwatches: ['#26282B', '#FBBF24', '#2F3236'],
    },
  },
};

export const UI_THEME_FAMILY_LIST: UIThemeFamilyMeta[] = [
  UI_THEMES.cobalt,
  UI_THEMES.emerald,
  UI_THEMES.amber,
];

export function resolveUITheme(
  family: UIThemeFamilyId = 'amber',
  mode: UIThemeMode = 'light'
): UIThemeTokens {
  const fam = UI_THEMES[family] || UI_THEMES.amber;
  return mode === 'dark' ? fam.dark : fam.light;
}

/**
 * Applies the selected theme tokens onto document.documentElement via CSS custom properties
 * and toggles the `.dark` class cleanly for Tailwind v4 `@custom-variant dark`.
 */
export function applyUIThemeToDocument(tokens: UIThemeTokens): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  root.classList.toggle('dark', tokens.mode === 'dark');
  root.dataset.nxTheme = `${tokens.family}-${tokens.mode}`;
  root.style.colorScheme = tokens.mode;

  root.style.setProperty('--nx-bg', tokens.bgWorkspace);
  root.style.setProperty('--nx-surface', tokens.bgSurface);
  root.style.setProperty('--nx-inactive', tokens.bgInactive);
  root.style.setProperty('--nx-hover', tokens.bgHover);
  root.style.setProperty('--nx-active-soft', tokens.bgActiveSoft);
  root.style.setProperty('--nx-accent', tokens.accentBg);
  root.style.setProperty('--nx-accent-hover', tokens.accentBgHover);
  root.style.setProperty('--nx-accent-fg', tokens.accentFg);
  root.style.setProperty('--nx-text', tokens.textPrimary);
  root.style.setProperty('--nx-text-inactive', tokens.textInactive);
  root.style.setProperty('--nx-text-muted', tokens.textMuted);
  root.style.setProperty('--nx-text-active', tokens.textActive);
  root.style.setProperty('--nx-border', tokens.border);
  root.style.setProperty('--nx-border-active', tokens.borderActive);
  root.style.setProperty('--nx-desk-dot', tokens.deskDot);
  root.style.setProperty('--nx-link', HYPERLINK_ROYAL_PURPLE);
}
