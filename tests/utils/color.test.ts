import { describe, expect, it } from 'vitest';
import { pastelRateColor, pctColor, rateColor } from '../../src/utils/color';

const RED = 'rgb(213, 84, 84)';
const YELLOW = 'rgb(196, 213, 84)';
const GREEN = 'rgb(66, 218, 129)';

describe('rateColor', () => {
  it('runs red → yellow → green', () => {
    expect(rateColor(0)).toBe(RED);
    expect(rateColor(0.5)).toBe(YELLOW);
    expect(rateColor(1)).toBe(GREEN);
  });

  it('interpolates within each segment', () => {
    expect(rateColor(0.25)).toBe('rgb(205, 149, 84)');
    expect(rateColor(0.75)).toBe('rgb(131, 216, 107)');
  });

  it('clamps out-of-range input', () => {
    expect(rateColor(-1)).toBe(RED);
    expect(rateColor(5)).toBe(GREEN);
  });
});

describe('pctColor', () => {
  it('colors wins/total, undefined with no sample', () => {
    expect(pctColor(0, 4)).toBe(RED);
    expect(pctColor(2, 4)).toBe(YELLOW);
    expect(pctColor(4, 4)).toBe(GREEN);
    expect(pctColor(0, 0)).toBeUndefined();
  });
});

describe('pastelRateColor', () => {
  it('runs rose → lime', () => {
    expect(pastelRateColor(0, 1)).toBe('rgb(255, 179, 186)');
    expect(pastelRateColor(1, 1)).toBe('rgb(186, 255, 179)');
    expect(pastelRateColor(1, 2)).toBe('rgb(221, 217, 183)');
  });

  it('reverses for lower-is-better rates', () => {
    expect(pastelRateColor(0, 1, true)).toBe('rgb(186, 255, 179)');
    expect(pastelRateColor(1, 1, true)).toBe('rgb(255, 179, 186)');
  });

  it('clamps and handles no sample', () => {
    expect(pastelRateColor(3, 2)).toBe('rgb(186, 255, 179)');
    expect(pastelRateColor(0, 0)).toBeUndefined();
  });
});
