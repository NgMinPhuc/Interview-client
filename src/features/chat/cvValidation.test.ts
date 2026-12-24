import { describe, expect, it } from 'vitest';
import { countCodePoints, MAX_TEXT_CV_CHARS, validateCvTextLength } from './cvValidation';

describe('B3: shared CV text code-point validation', () => {
  it('counts Unicode code points instead of UTF-16 code units for emoji', () => {
    const emoji40k = '😀'.repeat(40_000);
    expect(emoji40k.length).toBe(80_000);
    expect(countCodePoints(emoji40k)).toBe(40_000);
    expect(validateCvTextLength(emoji40k)).toBeNull();

    const emoji50k = '😀'.repeat(MAX_TEXT_CV_CHARS);
    expect(countCodePoints(emoji50k)).toBe(50_000);
    expect(validateCvTextLength(emoji50k)).toBeNull();

    const emoji50kPlus1 = '😀'.repeat(MAX_TEXT_CV_CHARS + 1);
    expect(validateCvTextLength(emoji50kPlus1)).toBe(
      'Nội dung CV có 50.001 ký tự, vượt quá giới hạn 50.000 ký tự.',
    );
  });
});
