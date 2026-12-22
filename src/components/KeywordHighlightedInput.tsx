import React, { useRef } from 'react';
import type { KeywordRule } from '../types/notes';
import { segmentTextWithKeywords } from '../lib/keywords';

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
  const segments = segmentTextWithKeywords(text, rules);
  return (
    <span className={className}>
      {segments.map((seg, idx) =>
        seg.color ? (
          <span
            key={idx}
            style={{ color: seg.color }}
            className="font-semibold"
          >
            {seg.text}
          </span>
        ) : (
          <React.Fragment key={idx}>{seg.text}</React.Fragment>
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
}

/**
 * Live keyword-colored textarea using a pixel-matched backdrop + transparent-text input layer.
 * Preserves native caret, selection, undo/redo, and paste while instantly highlighting keywords.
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
}) => {
  const backdropRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleScroll = () => {
    if (backdropRef.current && textareaRef.current) {
      backdropRef.current.scrollTop = textareaRef.current.scrollTop;
      backdropRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  const segments = segmentTextWithKeywords(value, rules);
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
            {segments.map((seg, idx) =>
              seg.color ? (
                <span key={idx} style={{ color: seg.color }}>
                  {seg.text}
                </span>
              ) : (
                <React.Fragment key={idx}>{seg.text}</React.Fragment>
              )
            )}
            {/* Trailing space ensures final blank newline height matches textarea */}
            {value.endsWith('\n') ? '\u200b' : null}
          </>
        )}
      </div>

      {/* Actual Interactive Textarea (transparent text, crisp visible caret) */}
      <textarea
        ref={textareaRef}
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
 * Single-line input that renders matching keywords in their configured text color while editing.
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
  const segments = segmentTextWithKeywords(value, rules);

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
          segments.map((seg, idx) =>
            seg.color ? (
              <span key={idx} style={{ color: seg.color }}>
                {seg.text}
              </span>
            ) : (
              <React.Fragment key={idx}>{seg.text}</React.Fragment>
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
