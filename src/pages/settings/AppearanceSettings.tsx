import type { ReactNode } from 'react';
import Segmented from '../../components/Segmented';
import MapIcon from '../../components/MapIcon';
import { resetSettings, updateSettings, useSettings } from '../../settingsStore';
import { useStore } from '../../store';
import { MAPS } from '../../constants';
import { SERIES_FORMATS, type DefaultDateRange, type ValorantMap } from '../../types';
import { POOL_SIZE, latestMapPool } from '../../utils/pickBan';
import {
  BASE_STATS,
  BEST_COLORS,
  DATE_RANGE_OPTIONS,
  FLAIR_COLORS,
  type ColorOption,
} from '../../utils/settings';
import { toast } from '../../toastStore';

/** Settings → Appearance and Layout. Every change applies and saves at once. */
export default function AppearanceSettings() {
  const s = useSettings();
  const series = useStore((st) => st.series);
  const pool = latestMapPool(series);
  const hidden = new Set(s.hiddenStats);

  const toggleStat = (key: string) => {
    const next = new Set(hidden);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    // Keep BASE_STATS order so the saved list is stable.
    updateSettings({ hiddenStats: BASE_STATS.map((b) => b.key).filter((k) => next.has(k)) });
  };

  const toggleCustomMap = (m: ValorantMap) => {
    const next = s.customPool.includes(m)
      ? s.customPool.filter((x) => x !== m)
      : [...s.customPool, m];
    updateSettings({ customPool: next });
  };

  const onReset = () => {
    const before = s;
    resetSettings();
    toast({
      message: 'Appearance and stat settings reset to defaults',
      action: { label: 'Undo', onClick: () => updateSettings(before) },
    });
  };

  return (
    <div className="space-y-8">
      <Section title="Style">
        <Field
          label="Flair color"
          hint="The accent on buttons, tabs, the top bar and selected filters."
        >
          <Swatches
            options={FLAIR_COLORS}
            value={s.flair}
            onChange={(flair) => updateSettings({ flair })}
          />
        </Field>
        <Field
          label="Best stat color"
          hint="Highlights the best value in each stat column, MVPs and the selected player."
        >
          <Swatches
            options={BEST_COLORS}
            value={s.best}
            onChange={(best) => updateSettings({ best })}
          />
        </Field>
      </Section>

      <Section title="Accessibility">
        <Check
          checked={s.colorblind}
          onChange={(colorblind) => updateSettings({ colorblind })}
          label="Colorblind-friendly colors"
          hint="Shows wins, gains and kills in blue and losses, drops and deaths in orange instead of green and red."
        />
      </Section>

      <Section title="Layout">
        <Check
          checked={s.compactTables}
          onChange={(compactTables) => updateSettings({ compactTables })}
          label="Compact tables"
          hint="Tighter rows in stat tables so more fits on screen."
        />
        <Check
          checked={s.tableCrosshair}
          onChange={(tableCrosshair) => updateSettings({ tableCrosshair })}
          label="Table hover crosshair"
          hint="Highlight the row and column under your cursor in tables."
        />
        <Check
          checked={s.hideHelpTips}
          onChange={(hideHelpTips) => updateSettings({ hideHelpTips })}
          label="Hide help tips"
          hint="Remove the small ? icons that explain each control."
        />
      </Section>

      <Section title="Stats">
        <Field
          label="Stats shown"
          hint="Unchecked stats disappear from every table, chart and filter on the site. Game entry still records them."
          action={
            hidden.size > 0 && (
              <button
                type="button"
                className="text-xs text-valorant-muted hover:text-white"
                onClick={() => updateSettings({ hiddenStats: [] })}
              >
                Show all
              </button>
            )
          }
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1">
            {BASE_STATS.map((b) => (
              <label
                key={b.key}
                className="flex items-center gap-2 text-sm cursor-pointer py-0.5 min-w-0"
                title={b.description}
              >
                <input
                  type="checkbox"
                  className="accent-valorant-red"
                  checked={!hidden.has(b.key)}
                  onChange={() => toggleStat(b.key)}
                />
                <span className="font-semibold w-14 shrink-0">{b.label}</span>
                <span className="text-xs text-valorant-muted truncate">{b.description}</span>
              </label>
            ))}
          </div>
        </Field>

        <Check
          checked={s.currentPoolOnly}
          onChange={(currentPoolOnly) => updateSettings({ currentPoolOnly })}
          label="Only show maps in the most recent pool"
          hint="Maps outside the pool are dropped from Stats, Maps, Heatmap, Agents and Players. Use the latest series' pool, or pick the 7 maps yourself."
        >
          <div className="mt-2">
            <Segmented
              value={s.poolSource}
              options={[
                { key: 'latest', label: 'Most recent series' },
                { key: 'custom', label: 'Select map pool' },
              ]}
              onChange={(poolSource) => updateSettings({ poolSource })}
            />
          </div>
          {s.poolSource === 'custom' ? (
            <div className="mt-2 space-y-1.5">
              <div className="text-xs text-valorant-muted">
                {s.customPool.length}/{POOL_SIZE} selected
                {s.customPool.length === 0 && ' (every map is shown until you pick some)'}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {MAPS.map((m) => {
                  const selected = s.customPool.includes(m);
                  const full = s.customPool.length >= POOL_SIZE;
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={!selected && full}
                      aria-pressed={selected}
                      onClick={() => toggleCustomMap(m)}
                      className={`flex items-center gap-2 rounded-md border px-2 py-1 text-sm text-left transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                        selected
                          ? 'border-valorant-red bg-valorant-red/15 text-white'
                          : 'border-white/10 bg-valorant-panel2 text-valorant-muted hover:text-white'
                      }`}
                    >
                      <MapIcon map={m} width={28} height={16} />
                      <span className="truncate">{m}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-valorant-muted">
            {pool.length > 0 ? (
              <>
                <span>Current pool:</span>
                {pool.map((m) => (
                  <span
                    key={m}
                    className="inline-flex items-center gap-1 rounded bg-valorant-panel2 px-1.5 py-0.5 text-valorant-accent"
                  >
                    <MapIcon map={m} width={20} height={12} />
                    {m}
                  </span>
                ))}
              </>
            ) : (
              <span>No series has a full 7-map pool yet, so every map is shown.</span>
            )}
          </div>
          )}
        </Check>

        <Check
          checked={s.excludeSubsByDefault}
          onChange={(excludeSubsByDefault) => updateSettings({ excludeSubsByDefault })}
          label="Exclude substitutes by default"
          hint={'Start the Stats page with "Include substitutes" unchecked.'}
        />

        <Field label="Default series format" hint="Preselected when adding a series.">
          <Segmented
            value={s.defaultSeriesFormat}
            options={SERIES_FORMATS.map((f) => ({ key: f, label: f }))}
            onChange={(defaultSeriesFormat) => updateSettings({ defaultSeriesFormat })}
          />
        </Field>

        <Field
          label="Default date range"
          hint="Filled in when you open Stats, Maps, Heatmap, Agents or Players without a date filter. You can still clear it."
        >
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="input w-44"
              value={s.defaultDateRange}
              onChange={(e) =>
                updateSettings({ defaultDateRange: e.target.value as DefaultDateRange })
              }
            >
              {DATE_RANGE_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
            {s.defaultDateRange === 'since' && (
              <input
                type="date"
                className="input w-44"
                value={s.defaultSince ?? ''}
                onChange={(e) => updateSettings({ defaultSince: e.target.value || null })}
              />
            )}
          </div>
        </Field>
      </Section>

      <div className="border-t border-white/10 pt-6">
        <button type="button" className="btn-ghost" onClick={onReset}>
          Reset to defaults
        </button>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-5">
      <h3 className="text-lg font-semibold border-b border-white/10 pb-1.5">{title}</h3>
      {children}
    </section>
  );
}

function Field({
  label,
  hint,
  action,
  children,
}: {
  label: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div>
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm font-semibold text-white">{label}</div>
          {action}
        </div>
        {hint && <p className="text-xs text-valorant-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function Check({
  checked,
  onChange,
  label,
  hint,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
  children?: ReactNode;
}) {
  return (
    <div>
      <label className="flex items-start gap-2.5 cursor-pointer">
        <input
          type="checkbox"
          className="accent-valorant-red mt-1"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span>
          <span className="block text-sm font-semibold text-white">{label}</span>
          {hint && <span className="block text-xs text-valorant-muted">{hint}</span>}
        </span>
      </label>
      {children && <div className="ml-6">{children}</div>}
    </div>
  );
}

function Swatches({
  options,
  value,
  onChange,
}: {
  options: ColorOption[];
  value: string;
  onChange: (id: string) => void;
}) {
  return (
    // Always one row: swatches share the width, and phones scroll sideways.
    <div className="flex gap-1 max-sm:scroll-row">
      {options.map((c, i) => {
        const selected = c.id === value;
        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onChange(c.id)}
            title={c.label}
            aria-pressed={selected}
            className={`flex-1 min-w-[52px] flex flex-col items-center gap-1 rounded-md px-0.5 py-1.5 transition-colors ${
              selected ? 'bg-valorant-panel2' : 'hover:bg-valorant-panel2/60'
            }`}
          >
            <span
              className={`w-7 h-7 rounded-full ${
                selected ? 'ring-2 ring-white ring-offset-2 ring-offset-valorant-panel2' : ''
              }`}
              style={{ backgroundColor: c.hex }}
            />
            <span
              className={`text-[10px] leading-tight text-center ${
                selected ? 'text-white font-semibold' : 'text-valorant-muted'
              }`}
            >
              {c.label}
              {i === 0 && !c.label.startsWith('Default') && (
                <span className="block text-valorant-muted font-normal">default</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
