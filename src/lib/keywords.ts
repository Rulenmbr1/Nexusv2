import type { KeywordRule, StickyNote, UserSettings } from '../types/notes';

export interface TextSegment {
  text: string;
  color?: string;
  matchedKeyword?: string;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Resolves the active keyword color rules for a specific note:
 * - If the note uses custom per-note keywords, per-note rules override global rules
 *   for matching words while also allowing standalone per-note keywords.
 */
export function getEffectiveKeywordRules(
  note: StickyNote,
  settings: UserSettings
): KeywordRule[] {
  const validGlobal = settings.globalKeywords.filter((r) => r.keyword.trim().length > 0);
  if (!note.useCustomKeywords) {
    return validGlobal;
  }
  const validLocal = note.keywordRules.filter((r) => r.keyword.trim().length > 0);
  // Merge: per-note rules take precedence over global rules with the same keyword
  const localKeys = new Set(validLocal.map((r) => r.keyword.trim().toLowerCase()));
  const inheritedGlobal = validGlobal.filter(
    (g) => !localKeys.has(g.keyword.trim().toLowerCase())
  );
  return [...validLocal, ...inheritedGlobal];
}

/**
 * Splits plain text into color-tagged segments based on active keyword rules.
 * Longest keywords match first so multi-word phrases win over shorter substrings.
 */
export function segmentTextWithKeywords(
  text: string,
  rules: KeywordRule[]
): TextSegment[] {
  if (!text) return [];
  const active = rules
    .map((r) => ({ ...r, keyword: r.keyword.trim() }))
    .filter((r) => r.keyword.length > 0)
    .sort((a, b) => b.keyword.length - a.keyword.length);

  if (active.length === 0) {
    return [{ text }];
  }

  const pattern = active.map((r) => escapeRegExp(r.keyword)).join('|');
  const regex = new RegExp(`(${pattern})`, 'gi');

  const segments: TextSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ text: text.slice(lastIndex, match.index) });
    }
    const matchedText = match[0];
    const matchedRule = active.find((r) =>
      r.caseSensitive
        ? r.keyword === matchedText
        : r.keyword.toLowerCase() === matchedText.toLowerCase()
    );

    if (matchedRule) {
      segments.push({
        text: matchedText,
        color: matchedRule.color,
        matchedKeyword: matchedRule.keyword,
      });
    } else {
      segments.push({ text: matchedText });
    }

    lastIndex = match.index + matchedText.length;
    if (match[0].length === 0) {
      regex.lastIndex++;
    }
  }

  if (lastIndex < text.length) {
    segments.push({ text: text.slice(lastIndex) });
  }

  return segments;
}
