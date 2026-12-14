import { afterEach, describe, expect, it } from 'vitest';
import { pastelRateColor, pctColor, rateColor } from '../../src/utils/color';
import { palette, setColorblindPalette } from '../../src/utils/palette';
import { hydrateSettings, updateSettings } from '../../src/settingsStore';

afterEach(() => setColorblindPalette(false));

describe('colorblind palette', () => {
  it('rate ramp runs red → green normally, orange → blue for colorblind users', () => {
    expect(rateColor(0)).toBe('rgb(213, 84, 84)');
    expect(rateColor(1)).toBe('rgb(66, 218, 129)');
    setColorblindPalette(true);
    expect(rateColor(0)).toBe('rgb(230, 126, 34)');
    expect(rateColor(0.5)).toBe('rgb(207, 207, 207)');
    expect(rateColor(1)).toBe('rgb(78, 163, 224)');
    expect(pctColor(1, 1)).toBe('rgb(78, 163, 224)');
  });

  it('pastel ramp switches ends too, and still reverses for lower-is-better', () => {
    expect(pastelRateColor(0, 4)).toBe('rgb(255, 179, 186)');
    setColorblindPalette(true);
    expect(pastelRateColor(0, 4)).toBe('rgb(255, 200, 150)');
    expect(pastelRateColor(4, 4)).toBe('rgb(170, 210, 245)');
    expect(pastelRateColor(4, 4, true)).toBe('rgb(255, 200, 150)');
    expect(pastelRateColor(0, 0)).toBeUndefined();
  });

  it('heatmap kill/death colors swap to blue/orange', () => {
    expect(palette().kill).toEqual([12, 163, 12]);
    setColorblindPalette(true);
    expect(palette().kill).toEqual([40, 120, 220]);
    expect(palette().death).toEqual([230, 120, 30]);
  });

  it('the setting toggles the page class and the computed palette together', () => {
    hydrateSettings(null, false);
    updateSettings({ colorblind: true });
    expect(document.documentElement).toHaveClass('colorblind');
    expect(rateColor(1)).toBe('rgb(78, 163, 224)');
    updateSettings({ colorblind: false });
    expect(document.documentElement).not.toHaveClass('colorblind');
    expect(rateColor(1)).toBe('rgb(66, 218, 129)');
  });
});
