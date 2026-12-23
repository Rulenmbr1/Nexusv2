import React, { useRef } from 'react';
import type { KeywordRule } from '../types/notes';
import { segmentTextWithKeywords } from '../lib/keywords';
import { HYPERLINK_ROYAL_PURPLE } from '../lib/uiThemes';

const URL_SPLIT_REGEX = /(https?:\/\/[^\s<>()]+|www\.[^\s<>()]+)/gi;
const URL_TEST_REGEX = /^(https?:\/\/[^\s<>()]+|www\.[^\s<>()]+)$/i;

interface RenderToken {
  text: string;
  color?: string;
  isLink?: boolean;
}

/**
 * Splits text so URLs are always styled in exclusive Royal Purple (#834DD8),
 * while non-URL text retains global/per-note keyword coloring.
 */
function segmentTextWithLinksAndKeywords(text: string, rules: KeywordRule[]): RenderToken[] {
  if (!text) return [];
  const parts = text.split(URL_SPLIT_REGEX);
  const tokens: RenderToken[] = [];

  for (const part of parts) {
    if (!part) continue;
    if (URL_TEST_REGEX.test(part)) {
      tokens.push({ text: part, color: HYPERLINK_ROYAL_PURPLE, isLink: true });
    } else {
      const kwSegs = segmentTextWithKeywords(part, rules);
      for (const seg of kwSegs) {
        tokens.push({ text: seg.text, color: seg.color });
      }
    }
  }
  return tokens;
}

interface HighlightedTextProps {
  text: string;
  rules: KeywordRule[];
  className?: string;
}

export const HighlightedText: React.FC<HighlightedTextProps> = ({
  text,
  rules,
  className,
}) => {
  if (!text) return null;
  const tokens = segmentTextWithLinksAndKeywords(text, rules);
  return (
    <span className={className}>
      {tokens.map((tok, idx) =>
        tok.isLink ? (
          <span
            key={idx}
            className="nx-link font-medium"
            style={{ color: HYPERLINK_ROYAL_PURPLE }}
          >
            {tok.text}
          </span>
        ) : tok.color ? (
          <span key={idx} style={{ color: tok.color }} className="font-semibold">
            {tok.text}
          </span>
        ) : (
          <React.Fragment key={idx}>{tok.text}</React.Fragment>
        )
      )}
    </span>
  );
};

interface KeywordTextareaProps {
  value: string;
  onChange: (value: string) => void;
  onPaste?: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void;
  rules: KeywordRule[];
  placeholder?: string;
  fontClassName: string;
  fontSizePx: number;
  lineHeightPx: number;
  textColor: string;
  mutedColor: string;
  minHeightPx?: number;
  externalTextareaRef?: React.MutableRefObject<HTMLTextAreaElement | null>;
}

/**
 * Live keyword- and hyperlink-colored textarea using a pixel-matched backdrop + transparent-text
 * input layer. URLs always render in Royal Purple (#834DD8) across every theme.
 */
export const KeywordTextarea: React.FC<KeywordTextareaProps> = ({
  value,
  onChange,
  onPaste,
  rules,
  placeholder,
  fontClassName,
  fontSizePx,
  lineHeightPx,
  textColor,
  mutedColor,
  minHeightPx = 220,
  externalTextareaRef,
}) => {
  const backdropRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleScroll = () => {
    if (backdropRef.current && textareaRef.current) {
      backdropRef.current.scrollTop = textareaRef.current.scrollTop;
      backdropRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  const tokens = segmentTextWithLinksAndKeywords(value, rules);
  const sharedTypography: React.CSSProperties = {
    fontSize: `${fontSizePx}px`,
    lineHeight: `${lineHeightPx}px`,
    letterSpacing: '0px',
  };

  return (
    <div
      className={`relative w-full ${fontClassName}`}
      style={{ minHeight: `${minHeightPx}px` }}
    >
      {/* Synchronized Highlight Backdrop */}
      <div
        ref={backdropRef}
        aria-hidden="true"
        className="pointer-events-none whitespace-pre-wrap break-words py-1 px-0.5 select-none"
        style={{
          ...sharedTypography,
          color: textColor,
          minHeight: `${minHeightPx}px`,
        }}
      >
        {value.length === 0 ? (
          <span style={{ color: mutedColor, opacity: 0.7 }}>{placeholder}</span>
        ) : (
          <>
            {tokens.map((tok, idx) =>
              tok.isLink ? (
                <span
                  key={idx}
                  className="nx-link"
                  style={{ color: HYPERLINK_ROYAL_PURPLE }}
                >
                  {tok.text}
                </span>
              ) : tok.color ? (
                <span key={idx} style={{ color: tok.color }}>
                  {tok.text}
                </span>
              ) : (
                <React.Fragment key={idx}>{tok.text}</React.Fragment>
              )
            )}
            {/* Trailing space ensures final blank newline height matches textarea */}
            {value.endsWith('\n') ? '\u200b' : null}
          </>
        )}
      </div>

      {/* Actual Interactive Textarea (transparent text, crisp visible caret) */}
      <textarea
        ref={(el) => {
          textareaRef.current = el;
          if (externalTextareaRef) externalTextareaRef.current = el;
        }}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onScroll={handleScroll}
        onPaste={onPaste}
        placeholder=""
        aria-label="Note content"
        spellCheck={true}
        className="absolute inset-0 w-full h-full resize-none bg-transparent py-1 px-0.5 focus:outline-none overflow-hidden"
        style={{
          ...sharedTypography,
          color: 'transparent',
          caretColor: textColor,
          WebkitTextFillColor: 'transparent',
        }}
      />
    </div>
  );
};

interface KeywordInlineInputProps {
  value: string;
  onChange: (value: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  rules: KeywordRule[];
  placeholder?: string;
  fontClassName?: string;
  fontSizePx?: number;
  textColor: string;
  mutedColor: string;
  strikethrough?: boolean;
  ariaLabel?: string;
}

/**
 * Single-line input that renders hyperlinks in Royal Purple and matching keywords in their color.
 */
export const KeywordInlineInput: React.FC<KeywordInlineInputProps> = ({
  value,
  onChange,
  onKeyDown,
  rules,
  placeholder,
  fontClassName = '',
  fontSizePx = 15,
  textColor,
  mutedColor,
  strikethrough = false,
  ariaLabel,
}) => {
  const backdropRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const tokens = segmentTextWithLinksAndKeywords(value, rules);

  const syncScroll = () => {
    requestAnimationFrame(() => {
      if (backdropRef.current && inputRef.current) {
        backdropRef.current.scrollLeft = inputRef.current.scrollLeft;
      }
    });
  };

  return (
    <div className={`relative w-full min-w-0 ${fontClassName}`}>
      <div
        ref={backdropRef}
        aria-hidden="true"
        className={`pointer-events-none w-full overflow-hidden whitespace-pre py-1 ${strikethrough ? 'line-through opacity-60' : ''}`}
        style={{
          fontSize: `${fontSizePx}px`,
          lineHeight: '1.45',
          color: textColor,
        }}
      >
        {value.length === 0 ? (
          <span style={{ color: mutedColor, opacity: 0.65 }}>{placeholder}</span>
        ) : (
          tokens.map((tok, idx) =>
            tok.isLink ? (
              <span
                key={idx}
                className="nx-link"
                style={{ color: HYPERLINK_ROYAL_PURPLE }}
              >
                {tok.text}
              </span>
            ) : tok.color ? (
              <span key={idx} style={{ color: tok.color }}>
                {tok.text}
              </span>
            ) : (
              <React.Fragment key={idx}>{tok.text}</React.Fragment>
            )
          )
        )}
      </div>
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          syncScroll();
        }}
        onScroll={syncScroll}
        onKeyUp={syncScroll}
        onClick={syncScroll}
        onSelect={syncScroll}
        onKeyDown={onKeyDown}
        aria-label={ariaLabel}
        className="absolute inset-0 w-full h-full bg-transparent py-1 focus:outline-none"
        style={{
          fontSize: `${fontSizePx}px`,
          lineHeight: '1.45',
          color: 'transparent',
          caretColor: textColor,
          WebkitTextFillColor: 'transparent',
        }}
      />
    </div>
  );
};
