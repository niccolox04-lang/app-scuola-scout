import { describe, expect, it } from 'vitest';
import { isSixDigitCode } from '../src/features/checkin/code';
import { isQuestionOpen } from '../src/features/predict/questionState';

describe('codice di backup', () => {
  it('accetta solo 6 cifre', () => {
    expect(isSixDigitCode('000000')).toBe(true);
    expect(isSixDigitCode('123456')).toBe(true);
    for (const v of ['12345', '1234567', '12a456', '', ' 123456']) {
      expect(isSixDigitCode(v)).toBe(false);
    }
  });
});

describe('stato domanda', () => {
  const future = new Date(Date.now() + 3_600_000).toISOString();
  const past = new Date(Date.now() - 3_600_000).toISOString();

  it('è aperta solo se in stato open e prima della scadenza', () => {
    expect(isQuestionOpen('open', future, Date.now())).toBe(true);
    expect(isQuestionOpen('open', past, Date.now())).toBe(false);
    expect(isQuestionOpen('settled', future, Date.now())).toBe(false);
    expect(isQuestionOpen('draft', future, Date.now())).toBe(false);
  });
});
