import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';
import { readFileSync } from 'node:fs';
import { resolveModelPricing, tokenCostUsd, modelBelongsToGroup, parseGooglePricingMarkdown, PricingStore } from '../pricing.mjs';
import { QuotaEstimator, WINDOW_MS } from '../quota-estimate.mjs';

const scope = s => createHash('sha256').update(s).digest('hex');

test('pricing resolves published Gemini 4, Gemini 3.8, Claude 5.5/4.6, GPT-OSS and scheduled date changes', () => {
  const nov2026 = Date.UTC(2026, 10, 19);
  const dec2026 = Date.UTC(2026, 11, 5);
  const jan2027 = Date.UTC(2027, 0, 5);

  const neon = resolveModelPricing('Gemini 4 Neon (XHigh)', nov2026);
  assert.equal(neon.canonical, 'Gemini Neon');
  assert.equal(neon.input, 3.0);
  assert.equal(neon.cacheRead, 0.15);
  assert.equal(neon.output, 15.0);
  assert.equal(neon.quotaWeight, 0.5);
  assert.equal(neon.exact, true);

  // Unversioned display names from newer Antigravity resolve identically to Gemini 4 *
  const neonUnver = resolveModelPricing('Gemini Neon (High)', nov2026);
  assert.equal(neonUnver.canonical, 'Gemini Neon');
  assert.equal(neonUnver.input, 3.0);
  assert.equal(neonUnver.quotaWeight, 0.5);
  assert.equal(neonUnver.exact, true);

  const hydroUnver = resolveModelPricing('Gemini Hydrogen (High)', nov2026);
  assert.equal(hydroUnver.canonical, 'Gemini Hydrogen');
  assert.equal(hydroUnver.input, 1.5);
  assert.equal(hydroUnver.quotaWeight, 0.5);

  const heliumUnver = resolveModelPricing('Gemini Helium (High)', nov2026);
  assert.equal(heliumUnver.canonical, 'Gemini Helium');
  assert.equal(heliumUnver.input, 1.5);
  assert.equal(heliumUnver.output, 7.5);

  const argonNov = resolveModelPricing('Gemini 4 Argon (Medium)', nov2026);
  const argonDec = resolveModelPricing('Orchestrator (Argon)', dec2026);
  assert.equal(argonNov.canonical, 'Gemini Argon');
  assert.equal(argonNov.input, 2.0);
  assert.equal(argonNov.output, 10.0);
  assert.equal(argonDec.canonical, 'Gemini Argon');
  assert.equal(argonDec.input, 4.0);
  assert.equal(argonDec.output, 20.0);

  const flashNov = resolveModelPricing('Gemini 3.8 Flash (High)', nov2026);
  const flashJan = resolveModelPricing('gemini-3.8-flash-tiered', jan2027);
  assert.equal(flashNov.input, 0.75);
  assert.equal(flashJan.input, 1.5);

  const liveFlashModels = {
    'Gemini 2.5 Flash': { id: 'gemini-2.5-flash', canonical: 'Gemini 2.5 Flash', input: { price: 0.3, schedule: null }, output: { price: 2.5, schedule: null }, cacheRead: { price: 0.03, schedule: null }, cacheWrite: { price: 0, schedule: null } },
    'Gemini 2.5 Flash-Lite': { id: 'gemini-2.5-flash-lite', canonical: 'Gemini 2.5 Flash-Lite', input: { price: 0.1, schedule: null }, output: { price: 0.4, schedule: null }, cacheRead: { price: 0.01, schedule: null }, cacheWrite: { price: 0, schedule: null } },
  };
  const liveLite = resolveModelPricing('Gemini 2.5 Flash-Lite (Medium)', nov2026, { liveModels: liveFlashModels });
  assert.equal(liveLite.canonical, 'Gemini 2.5 Flash-Lite');
  assert.equal(liveLite.input, 0.1);

  const opus55 = resolveModelPricing('Claude Opus 5.5 (High)', nov2026);
  assert.equal(opus55.canonical, 'Claude Opus 5.5');
  assert.equal(opus55.input, 4.0);
  assert.equal(opus55.cacheRead, 0.2);
  assert.equal(opus55.output, 20.0);
  assert.equal(opus55.cacheWrite, 5.0);

  const sonnet46 = resolveModelPricing('claude-sonnet-4-6', nov2026);
  assert.equal(sonnet46.input, 3.0);
  assert.equal(sonnet46.cacheRead, 0.3);

  const gptOss = resolveModelPricing('GPT-OSS 120B (Medium)', nov2026);
  assert.equal(gptOss.input, 0.15);
  assert.equal(gptOss.output, 0.6);

  assert.equal(resolveModelPricing('CompletelyUnknownModelX', nov2026), null);

  const cost = tokenCostUsd({ uncached: 1_000_000, cacheRead: 10_000_000, cacheWrite: 0, output: 100_000 }, neon);
  assert.ok(Math.abs(cost - (3.0 + 1.5 + 1.5)) < 1e-6);

  const geminiGroup = { id: 'gemini', name: 'Gemini Models' };
  const thirdParty = { id: '3p', name: 'Claude and GPT models' };
  assert.equal(modelBelongsToGroup('Orchestrator (Carbon)', geminiGroup), true);
  assert.equal(modelBelongsToGroup('Claude Opus 5.5 (High)', geminiGroup), false);
  assert.equal(modelBelongsToGroup('Claude Opus 5.5 (High)', thirdParty), true);
  assert.equal(modelBelongsToGroup('GPT-OSS 120B (Medium)', thirdParty), true);
});

test('QuotaEstimator calibrates equivalent API quota and reverse-projects remaining tokens accurately', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ag-quota-est-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const estimator = new QuotaEstimator(dir);
  const now = Date.UTC(2026, 10, 19, 8, 0, 0);
  const reset5h = new Date(now + 3 * 3600 * 1000).toISOString();
  const resetWeekly = new Date(now + 5 * 86400 * 1000).toISOString();
  const acct = scope('user@example.test');

  const groups = [
    {
      id: 'gemini',
      name: 'Gemini Models',
      description: 'Models within this group: Gemini 4 Neon, Gemini 4 Argon, Gemini 4 Hydrogen, Gemini 3.8 Flash',
      windows: {
        '5h': { available: true, remaining: 0.9, resetAt: reset5h, disabled: false },
        weekly: { available: true, remaining: 0.75, resetAt: resetWeekly, disabled: false },
      },
    },
  ];

  // Inside 5h window: 1M uncached ($3) + 10M cacheRead ($1.5) + 0.1M output ($1.5) = $6.00 across 10 requests
  // With 10% used (remaining = 0.9), total 5h equivalent API quota = $6.00 / 0.10 = $60.00, remaining = $54.00
  const records = Array.from({ length: 10 }, (_, i) => ({
    id: `r${i}`,
    at: now - 3600 * 1000 + i * 1000,
    model: 'Gemini 4 Neon (XHigh)',
    uncached: 100_000,
    cacheRead: 1_000_000,
    cacheWrite: 0,
    output: 10_000,
  }));
  // Older record inside weekly window but outside 5h window: $44.00 of Gemini 4 Argon
  // Total weekly cost = $6 + $44 = $50.00; with 25% used (remaining = 0.75), weekly total = $200, remaining = $150
  records.push({
    id: 'older-argon',
    at: now - 24 * 3600 * 1000,
    model: 'Gemini 4 Argon (Medium)',
    uncached: 10_000_000, // $20
    cacheRead: 140_000_000, // $14
    cacheWrite: 0,
    output: 1_000_000, // $10
  });

  const result = await estimator.estimate({ scope: acct, groups, records, activeModel: 'Gemini 4 Neon (XHigh)', now });
  const g = result.groups[0];
  assert.equal(g.id, 'gemini');
  assert.equal(g.activeModel, 'Gemini Neon');

  const w5 = g.windows['5h'];
  assert.equal(w5.calibrated, true);
  assert.equal(w5.calibrationSource, 'current-window');
  assert.equal(w5.confidence, 'high');
  assert.equal(w5.usedCostUsd, 6);
  assert.equal(w5.usedQuotaUsd, 3);
  assert.equal(w5.totalQuotaUsd, 30);
  assert.equal(w5.remainingQuotaUsd, 27);
  assert.ok(w5.estimatedRemainingTokens > 0);
  // Active model Neon: 11.1M total tokens cost $6.00 API ($3.00 base quota) => $27 / (0.54054 * 0.5) * 1M = 99.9M tokens
  assert.ok(Math.abs(w5.activeModelRemainingTokens - 99_900_000) < 200_000);

  const ww = g.windows.weekly;
  assert.equal(ww.calibrated, true);
  assert.equal(ww.usedCostUsd, 50);
  assert.equal(ww.usedQuotaUsd, 47);
  assert.equal(ww.totalQuotaUsd, 188);
  assert.equal(ww.remainingQuotaUsd, 141);
  assert.ok(ww.estimatedRemainingTokens > 0);

  // Per-model table includes active Neon first, plus Argon, Hydrogen, Flash
  assert.equal(g.models[0].model, 'Gemini Neon');
  assert.equal(g.models[0].active, true);
  assert.ok(g.models.some(m => m.model === 'Gemini Argon'));
  assert.ok(g.models.some(m => m.model === 'Gemini Hydrogen'));

  // Wait for disk persistence, then simulate a fresh 5h window reset (remaining = 1.0, 0 requests in new window)
  await estimator.writeQueue;
  const freshEstimator = new QuotaEstimator(dir);
  const later = now + WINDOW_MS['5h'] + 60_000;
  const nextReset5h = new Date(later + WINDOW_MS['5h']).toISOString();
  const afterReset = await freshEstimator.estimate({
    scope: acct,
    groups: [{
      ...groups[0],
      windows: {
        '5h': { available: true, remaining: 1.0, resetAt: nextReset5h, disabled: false },
        weekly: { available: true, remaining: 0, resetAt: resetWeekly, disabled: false },
      },
    }],
    records,
    activeModel: 'Gemini 4 Neon (XHigh)',
    now: later,
  });

  const reset5hEst = afterReset.groups[0].windows['5h'];
  assert.equal(reset5hEst.calibrated, true);
  assert.equal(reset5hEst.calibrationSource, 'prior-window');
  assert.equal(reset5hEst.totalQuotaUsd, 30);
  assert.equal(reset5hEst.remainingQuotaUsd, 30);
  assert.ok(reset5hEst.estimatedRemainingTokens > 0);

  // Exhausted weekly window reports 0 remaining tokens honestly
  const exhaustedWeekly = afterReset.groups[0].windows.weekly;
  assert.equal(exhaustedWeekly.calibrated, true);
  assert.equal(exhaustedWeekly.remainingQuotaUsd, 0);
  assert.equal(exhaustedWeekly.estimatedRemainingTokens, 0);

  // Different account has no calibration leak
  const otherResult = await freshEstimator.estimate({
    scope: scope('other@example.test'),
    groups: [{
      ...groups[0],
      windows: {
        '5h': { available: true, remaining: 1.0, resetAt: nextReset5h, disabled: false },
        weekly: { available: true, remaining: 1.0, resetAt: resetWeekly, disabled: false },
      },
    }],
    records: [],
    now: later,
  });
  assert.equal(otherResult.groups[0].windows['5h'].calibrated, false);
  assert.equal(otherResult.groups[0].windows['5h'].reason, 'waiting-usage');
  await freshEstimator.writeQueue;
});

test('parseGooglePricingMarkdown and PricingStore parse live Google schedules, future models, and custom overrides', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ag-pricing-store-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const sampleMd = `
## Gemini 4 Argon {% id="gemini-4-argon" %}
*[\`gemini-4-argon\`](/docs/models/gemini-4-argon)*
{% tabs %}
  {% tab title="Standard" %}
  {% table %}
  * Feature
  * Free Tier
  * Paid Tier, per 1M tokens in USD
  ---
  * Input price
  * Not available
  * $2.00 through November 30, 2026. $4.00 starting December 1, 2026.
  ---
  * Output price (including thinking tokens)
  * Not available
  * $10.00 through November 30, 2026. $20.00 starting December 1, 2026.
  ---
  * Context caching price
  * Not available
  * $0.10 through November 30, 2026. $0.20 starting December 1, 2026. Implicit caching only.
  {% /table %}
  {% /tab %}
{% /tabs %}

## Gemini 5 Xenon {% id="gemini-5-xenon" %}
*[\`gemini-5-xenon\`](/docs/models/gemini-5-xenon)*
{% tabs %}
  {% tab title="Standard" %}
  {% table %}
  * Feature
  * Free Tier
  * Paid Tier, per 1M tokens in USD
  ---
  * Input price
  * Not available
  * $6.00
  ---
  * Output price (including thinking tokens)
  * Not available
  * $30.00
  ---
  * Context caching price
  * Not available
  * $0.30
  {% /table %}
  {% /tab %}
{% /tabs %}

## Gemini 3.8 Flash TTS {% id="gemini-3.8-flash-tts" %}
*[\`gemini-3.8-flash-tts\`](/docs/models/gemini-3.8-flash-tts)*
{% table %}
  * Feature
  * Free Tier
  * Paid Tier
  ---
  * Input price
  * Free
  * $0.50 (text)
  ---
  * Output price
  * Free
  * $9.00 (audio)
{% /table %}
`;
  const parsed = parseGooglePricingMarkdown(sampleMd);
  assert.ok(parsed['Gemini 4 Argon']);
  assert.ok(parsed['Gemini 5 Xenon']);
  assert.equal(parsed['Gemini 3.8 Flash TTS'], undefined, 'TTS audio-only models should be excluded');

  let fetchCalls = 0;
  const store = new PricingStore(join(dir, 'pricing-config.json'), {
    fetchImpl: async () => { fetchCalls++; return { ok: true, status: 200, text: async () => sampleMd }; },
  });
  const live = await store.refreshLive({ force: true, now: Date.UTC(2026, 10, 20, 10, 0, 0) });
  assert.equal(live.ok, true);
  assert.equal(live.liveModelCount, 2);
  assert.equal(fetchCalls, 1);

  // Cached within TTL
  const cached = await store.refreshLive({ force: false, now: Date.UTC(2026, 10, 20, 11, 0, 0) });
  assert.equal(cached.cached, true);
  assert.equal(fetchCalls, 1);

  // Future model resolved straight from live Google pricing
  const opts = await store.options();
  const xenon = resolveModelPricing('Gemini 5 Xenon (High)', Date.UTC(2026, 10, 20), opts);
  assert.equal(xenon.canonical, 'Gemini 5 Xenon');
  assert.equal(xenon.input, 6);
  assert.equal(xenon.output, 30);
  assert.equal(xenon.cacheRead, 0.3);
  assert.equal(xenon.source, 'live-google');

  // Schedule changes at Dec 1
  assert.equal(resolveModelPricing('Gemini 4 Argon', Date.UTC(2026, 10, 20), opts).input, 2);
  assert.equal(resolveModelPricing('Gemini 4 Argon', Date.UTC(2026, 11, 2), opts).input, 4);

  // Custom override wins over live and persists across reload
  await store.setOverride('Gemini 4 Argon', { input: 4.5, cacheRead: 0.25, cacheWrite: 0, output: 22 });
  const reloaded = new PricingStore(join(dir, 'pricing-config.json'));
  const reloadedOpts = await reloaded.options();
  const overridden = resolveModelPricing('Gemini 4 Argon (Medium)', Date.UTC(2026, 10, 20), reloadedOpts);
  assert.equal(overridden.input, 4.5);
  assert.equal(overridden.output, 22);
  assert.equal(overridden.source, 'custom');
  assert.equal(overridden.hasOverride, true);
  assert.equal(overridden.defaultPricing.input, 2);

  await assert.rejects(() => reloaded.setOverride('Gemini 4 Argon', { input: -1, cacheRead: 0, output: 1 }));
  await reloaded.clearOverride('Gemini 4 Argon');
  assert.equal(resolveModelPricing('Gemini 4 Argon', Date.UTC(2026, 10, 20), await reloaded.options()).source, 'live-google');

  // New plain Markdown + HTML table format (2026-12 Google pricing.md.txt migration)
  const htmlMd = `
## Gemini Carbon {#gemini-4-carbon}

*[\`gemini-4-carbon\`](/docs/models/gemini-4-carbon)*

Standard

<table>
<thead><tr><th>Feature</th><th>Free Tier</th><th>Paid Tier, per 1M tokens in USD</th></tr></thead>
<tbody>
<tr><th>Input price</th><th>Not available</th><th>$4.00</th></tr>
<tr><td>Output price (including thinking tokens)</td><td>Not available</td><td>$20.00</td></tr>
<tr><td>Context caching price</td><td>Not available</td><td>$0.20 Implicit caching only.</td></tr>
</tbody>
</table>

## Gemini Helium {#gemini-helium}

*[\`gemini-helium\`](/docs/models/gemini-helium)*

Standard

<table>
<tbody>
<tr><th>Input price</th><th>Not available</th><th>$1.50</th></tr>
<tr><td>Output price (including thinking tokens)</td><td>Not available</td><td>$7.50</td></tr>
<tr><td>Context caching price</td><td>Not available</td><td>$0.075</td></tr>
</tbody>
</table>
`;
  const htmlParsed = parseGooglePricingMarkdown(htmlMd);
  assert.deepEqual(
    { c: htmlParsed['Gemini Carbon']?.id, ci: htmlParsed['Gemini Carbon']?.input.price, co: htmlParsed['Gemini Carbon']?.output.price, cc: htmlParsed['Gemini Carbon']?.cacheRead.price },
    { c: 'gemini-4-carbon', ci: 4, co: 20, cc: 0.2 },
  );
  assert.deepEqual(
    { h: htmlParsed['Gemini Helium']?.id, hi: htmlParsed['Gemini Helium']?.input.price, ho: htmlParsed['Gemini Helium']?.output.price, hc: htmlParsed['Gemini Helium']?.cacheRead.price },
    { h: 'gemini-helium', hi: 1.5, ho: 7.5, hc: 0.075 },
  );
  const carbonResolved = resolveModelPricing('Gemini 4 Carbon (High)', Date.UTC(2026, 11, 22), { liveModels: htmlParsed });
  assert.equal(carbonResolved.source, 'live-google');
  assert.equal(carbonResolved.canonical, 'Gemini Carbon');
  assert.equal(carbonResolved.input, 4);
  assert.equal(carbonResolved.output, 20);
  assert.equal(carbonResolved.cacheRead, 0.2);

  const carbonNewResolved = resolveModelPricing('Gemini Carbon (Medium)', Date.UTC(2026, 11, 22), { liveModels: htmlParsed });
  assert.equal(carbonNewResolved.source, 'live-google');
  assert.equal(carbonNewResolved.canonical, 'Gemini Carbon');
  assert.equal(carbonNewResolved.input, 4);
});

test('QuotaEstimator exposes windowStartAt and computes checkpoint-based incremental delta calibration', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ag-quota-delta-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const estimator = new QuotaEstimator(dir);
  const acct = scope('delta@example.test');
  const resetWeekly = '2026-11-25T02:31:10.000Z';
  const expectedStart = new Date(Date.parse(resetWeekly) - WINDOW_MS.weekly).toISOString();
  const t1 = Date.parse('2026-11-19T06:00:00.000Z');
  const t2 = Date.parse('2026-11-20T06:00:00.000Z');

  // Earlier in the week: Argon consumed 20% of weekly at $20 ($100 implied weekly)
  const earlyRecords = [
    { id: 'e1', at: t1 - 3600e3, model: 'Gemini 4 Argon (Medium)', uncached: 5_000_000, cacheRead: 50_000_000, cacheWrite: 0, output: 500_000 }, // $10 + $5 + $5 = $20
  ];
  const groupBase = remaining => [{
    id: 'gemini',
    name: 'Gemini Models',
    windows: {
      '5h': { available: true, remaining: 0.9, resetAt: new Date(t2 + 3600e3).toISOString(), disabled: false },
      weekly: { available: true, remaining, resetAt: resetWeekly, disabled: false },
    },
  }];

  const first = await estimator.estimate({ scope: acct, groups: groupBase(0.8), records: earlyRecords, now: t1 });
  const w1 = first.groups[0].windows.weekly;
  assert.equal(w1.windowStartAt, expectedStart);
  assert.equal(w1.totalQuotaUsd, 100);
  assert.equal(w1.delta.available, false);

  // Next day: switched to Neon, spent $30 across 4 requests while weekly dropped from 80% -> 70% (deltaFraction = 0.10 => $300 implied delta weekly!)
  const newRecords = [
    ...earlyRecords,
    ...Array.from({ length: 4 }, (_, i) => ({
      id: `n${i}`,
      at: t1 + (i + 1) * 3600e3,
      model: 'Gemini 4 Neon (XHigh)',
      uncached: 1_250_000, // $3.75 * 4 = $15
      cacheRead: 12_500_000, // $1.875 * 4 = $7.5
      cacheWrite: 0,
      output: 125_000, // $1.875 * 4 = $7.5 => total $30
    })),
  ];
  const second = await estimator.estimate({ scope: acct, groups: groupBase(0.7), records: newRecords, now: t2 });
  const w2 = second.groups[0].windows.weekly;
  // Full window: ($20 Argon + $15 quota-weighted Neon) / 0.30 = $116.67
  assert.equal(w2.totalQuotaUsd, 116.67);
  // Delta: $15 quota-weighted ($30 raw API) / 0.10 = $150.00, remaining = $105.00
  assert.equal(w2.delta.available, true);
  assert.equal(w2.delta.confidence, 'high');
  assert.equal(w2.delta.deltaCostUsd, 30);
  assert.equal(w2.delta.deltaQuotaUsd, 15);
  assert.equal(w2.delta.totalQuotaUsd, 150);
  assert.equal(w2.delta.remainingQuotaUsd, 105);
  assert.equal(w2.delta.sinceAt, new Date(t1).toISOString());

  // Custom pricing override immediately re-values BOTH full-window AND delta!
  const withOverride = await estimator.estimate({
    scope: acct,
    groups: groupBase(0.7),
    records: newRecords,
    now: t2,
    pricingOptions: { overrides: { 'Gemini 4 Neon': { input: 6, cacheRead: 0.3, cacheWrite: 0, output: 30 } }, liveModels: {} },
  });
  assert.equal(withOverride.groups[0].windows.weekly.delta.deltaCostUsd, 60);
  assert.equal(withOverride.groups[0].windows.weekly.delta.totalQuotaUsd, 600);
  await estimator.writeQueue;
});

test('weekly remaining tokens uses actual weekly reset window mix instead of pre-reset rolling 7d records, and ignores jitter dips', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ag-quota-reset-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const estimator = new QuotaEstimator(dir);
  const acct = scope('reset-align@example.test');
  const weeklyStart = Date.parse('2026-11-21T09:00:52.000Z');
  const weeklyReset = new Date(weeklyStart + WINDOW_MS.weekly).toISOString();
  const now = Date.parse('2026-11-22T17:00:00.000Z');
  const reset5h = new Date(now + 2 * 3600e3).toISOString();

  // Heavy pre-reset usage 2 days before weeklyStart (still within rolling 7d, but BEFORE actual weekly reset!)
  const preReset = [
    { id: 'pre1', at: weeklyStart - 2 * 86400e3, model: 'Gemini 4 Neon (XHigh)', uncached: 50_000_000, cacheRead: 0, cacheWrite: 0, output: 5_000_000 }, // very expensive $4.09/1M
  ];
  // Post-reset usage inside [weeklyStart, now]: cheap high-cache Flash traffic (100M total tokens, $20 cost => $0.20/1M)
  // At 50% used (remaining = 0.50), remaining tokens MUST be ~100M (not distorted by pre-reset Neon!)
  const postReset = [
    { id: 'post1', at: weeklyStart + 3600e3, model: 'Gemini 3.8 Flash (High)', uncached: 10_000_000, cacheRead: 88_000_000, cacheWrite: 0, output: 2_000_000 },
  ];

  const groups = [{
    id: 'gemini',
    name: 'Gemini Models',
    windows: {
      '5h': { available: true, remaining: 1.0, resetAt: reset5h, disabled: false },
      weekly: { available: true, remaining: 0.5, resetAt: weeklyReset, disabled: false },
    },
  }];

  const res = await estimator.estimate({ scope: acct, groups, records: [...preReset, ...postReset], now });
  const g = res.groups[0];
  assert.equal(g.recentBasis, 'weekly-reset');
  assert.equal(g.recentSinceAt, new Date(weeklyStart).toISOString());
  assert.equal(g.recentTokens, 100_000_000);
  const ww = g.windows.weekly;
  assert.equal(ww.windowStartAt, new Date(weeklyStart).toISOString());
  assert.equal(ww.usedTokens, 100_000_000);
  // Remaining 50% at identical post-reset mix must equal usedTokens (100M) and totalTokens must equal 200M
  assert.ok(Math.abs(ww.estimatedRemainingTokens - 100_000_000) < 100_000, `Expected ~100M, got ${ww.estimatedRemainingTokens}`);
  assert.ok(Math.abs(ww.estimatedTotalTokens - 200_000_000) < 200_000, `Expected ~200M, got ${ww.estimatedTotalTokens}`);

  // When current weekly window has 0 records yet, fall back to rolling 7d
  const emptyRes = await estimator.estimate({ scope: acct, groups, records: preReset, now });
  assert.equal(emptyRes.groups[0].recentBasis, 'rolling');
  assert.equal(emptyRes.groups[0].recentWindowDays, 7);

  // Jitter dip checkpoint must not poison delta calibration
  const tA = weeklyStart + 7200e3;
  const tDip = tA + 1800e3;
  const tB = tDip + 1800e3;
  const jitterState = await estimator.load(acct);
  jitterState.checkpoints['gemini:weekly'] = {
    resetAt: weeklyReset,
    points: [
      { at: tA, usedFraction: 0.50, requests: 1 },
      { at: tDip, usedFraction: 0.48, requests: 2 }, // transient API dip
    ],
  };
  const recsWithDelta = [
    ...postReset,
    ...Array.from({ length: 4 }, (_, i) => ({
      id: `d${i}`, at: tA + 60_000 + i * 60_000, model: 'Gemini 4 Neon (XHigh)',
      uncached: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 0, // $3 each = $12 total
    })),
  ];
  const jitterRes = await estimator.estimate({
    scope: acct,
    groups: [{ ...groups[0], windows: { ...groups[0].windows, weekly: { available: true, remaining: 0.46, resetAt: weeklyReset, disabled: false } } }],
    records: recsWithDelta,
    now: tB,
  });
  // Must use tA (0.50 -> 0.54, Δ=0.04, $12 => $300) rather than dipped tDip (0.48 -> 0.54, Δ=0.06)
  assert.equal(jitterRes.groups[0].windows.weekly.delta.sinceAt, new Date(tA).toISOString());
  assert.equal(jitterRes.groups[0].windows.weekly.delta.deltaFraction, 0.04);
  await estimator.writeQueue;
});

test('usage-ui and inline-widget compile cleanly with custom period and quota estimate features', () => {
  const usageSrc = readFileSync(new URL('../../../compat/usage-ui.cjs', import.meta.url), 'utf8');
  const inlineSrc = readFileSync(new URL('../../../compat/inline-widget.cjs', import.meta.url), 'utf8');
  assert.doesNotThrow(() => new Script(usageSrc));
  assert.doesNotThrow(() => new Script(inlineSrc));
  assert.ok(usageSrc.includes('data-period="custom"'));
  assert.ok(usageSrc.includes('applyBarGeometry'));
  assert.ok(usageSrc.includes('estimate-tab'));
  assert.ok(usageSrc.includes('est-fetch-pricing'));
  assert.ok(usageSrc.includes('est-price-editor'));
  assert.ok(inlineSrc.includes('est-tok-row'));
});

test('QuotaEstimator preserves disabled 5h window metadata when weekly quota is exhausted', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ag-quota-disabled-5h-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const estimator = new QuotaEstimator(dir);
  const now = Date.UTC(2026, 11, 2, 4, 30, 0);
  const resetWeekly = new Date(now + 34 * 3600 * 1000).toISOString();
  const res = await estimator.estimate({
    scope: scope('exhausted-weekly@example.test'),
    groups: [{
      id: '3p',
      name: 'Claude and GPT models',
      windows: {
        '5h': { available: true, remaining: 1, resetAt: null, disabled: true },
        weekly: { available: true, remaining: 0, resetAt: resetWeekly, disabled: false },
      },
    }],
    records: [],
    now,
  });
  const w5 = res.groups[0].windows['5h'];
  assert.equal(w5.available, true);
  assert.equal(w5.disabled, true);
  assert.equal(w5.blockedByWeekly, true);
  assert.equal(w5.reason, 'weekly-exhausted');
  assert.equal(w5.remaining, 1);
  assert.equal(w5.estimatedRemainingTokens, 0);
  assert.equal(res.groups[0].windows.weekly.remaining, 0);
  assert.equal(res.groups[0].windows.weekly.estimatedRemainingTokens, 0);
  await estimator.writeQueue;
});

test('multi-model Ultra 5x switches between Hydrogen/Neon and Carbon keep baseline USD pool stable at ~$200 and preserve pre-Dec-2026 schedule', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ag-quota-multimodel-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const estimator = new QuotaEstimator(dir);
  const acct = scope('ultra5x@example.test');
  const tPhase1 = Date.UTC(2026, 11, 1, 17, 0, 0);
  const tPhase2 = Date.UTC(2026, 11, 2, 2, 0, 0);
  const resetWeekly = Date.UTC(2026, 11, 7, 0, 0, 0);
  const reset5h = Date.UTC(2026, 11, 2, 4, 0, 0);

  // Live Google pricing after Dec 1 drops "through Nov 30, 2026" schedule; pre-Dec records must still keep $2/$10/$0.10
  const postDecLive = {
    liveModels: {
      'Gemini 4 Carbon': {
        id: 'gemini-4-carbon',
        canonical: 'Gemini 4 Carbon',
        input: { price: 4.0, schedule: null },
        output: { price: 20.0, schedule: null },
        cacheRead: { price: 0.2, schedule: null },
        cacheWrite: { price: 0, schedule: null },
      },
    },
  };
  assert.equal(resolveModelPricing('Gemini 4 Carbon (Medium)', Date.UTC(2026, 10, 28), postDecLive).input, 2.0);
  assert.equal(resolveModelPricing('Gemini 4 Carbon (Medium)', Date.UTC(2026, 11, 2), postDecLive).input, 4.0);

  // Phase 1: Hydrogen ($20 API => $10 base) + Neon ($20 API => $10 base) = $40 API / $20 base consumes 10% weekly
  const phase1Recs = [
    { id: 'h1', at: tPhase1 - 7200e3, model: 'Gemini 4 Hydrogen (XHigh)', uncached: 5_000_000, cacheRead: 100_000_000, cacheWrite: 0, output: 666_667 }, // 7.5 + 7.5 + 5.0 = $20 API ($10 base)
    { id: 'n1', at: tPhase1 - 3600e3, model: 'Gemini 4 Neon (High)', uncached: 2_500_000, cacheRead: 50_000_000, cacheWrite: 0, output: 333_333 }, // 7.5 + 7.5 + 5.0 = $20 API ($10 base)
  ];
  const makeGroups = remWeekly => [{
    id: 'gemini',
    name: 'Gemini Models',
    windows: {
      '5h': { available: true, remaining: 0.8, resetAt: new Date(reset5h).toISOString(), disabled: false },
      weekly: { available: true, remaining: remWeekly, resetAt: new Date(resetWeekly).toISOString(), disabled: false },
    },
  }];

  const est1 = await estimator.estimate({ scope: acct, groups: makeGroups(0.90), records: phase1Recs, activeModel: 'Gemini 4 Hydrogen (XHigh)', now: tPhase1, pricingOptions: postDecLive });
  assert.ok(Math.abs(est1.groups[0].windows.weekly.totalQuotaUsd - 200) < 0.5, `Phase 1 expected ~$200, got ${est1.groups[0].windows.weekly.totalQuotaUsd}`);

  // Phase 2: Switch to Carbon ($60 API => $60 base) consuming another 30% weekly (remaining = 0.60)
  const phase2Recs = [
    ...phase1Recs,
    { id: 'c1', at: tPhase2 - 3600e3, model: 'Gemini 4 Carbon (High)', uncached: 5_000_000, cacheRead: 100_000_000, cacheWrite: 0, output: 1_000_000 }, // 20 + 20 + 20 = $60 API ($60 base)
  ];
  const est2 = await estimator.estimate({ scope: acct, groups: makeGroups(0.60), records: phase2Recs, activeModel: 'Gemini 4 Carbon (High)', now: tPhase2, pricingOptions: postDecLive });
  const ww2 = est2.groups[0].windows.weekly;
  assert.ok(Math.abs(ww2.totalQuotaUsd - 200) < 0.5, `Phase 2 expected ~$200, got ${ww2.totalQuotaUsd}`);
  assert.ok(Math.abs(ww2.delta.totalQuotaUsd - 200) < 0.5, `Delta expected ~$200, got ${ww2.delta.totalQuotaUsd}`);

  const mCarbon = est2.groups[0].models.find(m => m.model === 'Gemini Carbon');
  const mNeon = est2.groups[0].models.find(m => m.model === 'Gemini Neon');
  const mHydro = est2.groups[0].models.find(m => m.model === 'Gemini Hydrogen');
  assert.ok(mHydro.remainingWeeklyTokens > mNeon.remainingWeeklyTokens);
  assert.ok(mNeon.remainingWeeklyTokens > mCarbon.remainingWeeklyTokens);
  await estimator.writeQueue;
});

test('QuotaEstimator recalibrate resets baselines for family-shared accounts and filters foreign account sessions', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ag-quota-recal-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const estimator = new QuotaEstimator(dir);
  const sharedAcct = scope('family-shared@example.test');
  const foreignAcct = scope('other-local-acct@example.test');
  const t0 = Date.UTC(2026, 11, 2, 6, 0, 0);
  const reset5h = new Date(t0 + 4 * 3600e3).toISOString();
  const resetWeekly = new Date(t0 + 5 * 86400e3).toISOString();
  const reset3p = new Date(t0 + 3 * 86400e3).toISOString();

  // Foreign account ran an active session [t0 - 30m, t0 - 15m]; its records leaked into sharedAcct's array
  await estimator.estimate({
    scope: foreignAcct,
    groups: [{ id: 'gemini', name: 'Gemini', windows: { '5h': { available: true, remaining: 0.9, resetAt: reset5h }, weekly: { available: true, remaining: 0.9, resetAt: resetWeekly } } }],
    records: [{ id: 'f1', at: t0 - 30 * 60e3, model: 'Gemini 4 Carbon', uncached: 5_000_000, cacheRead: 0, cacheWrite: 0, output: 0 }],
    now: t0 - 30 * 60e3,
  });
  await estimator.estimate({
    scope: foreignAcct,
    groups: [{ id: 'gemini', name: 'Gemini', windows: { '5h': { available: true, remaining: 0.8, resetAt: reset5h }, weekly: { available: true, remaining: 0.85, resetAt: resetWeekly } } }],
    records: [
      { id: 'f1', at: t0 - 30 * 60e3, model: 'Gemini 4 Carbon', uncached: 5_000_000, cacheRead: 0, cacheWrite: 0, output: 0 },
      { id: 'f2', at: t0 - 20 * 60e3, model: 'Gemini 4 Carbon', uncached: 5_000_000, cacheRead: 0, cacheWrite: 0, output: 0 },
    ],
    now: t0 - 15 * 60e3,
  });
  await estimator.writeQueue;

  // Family members consumed 50% of sharedAcct's weekly while local device only spent $2 => artificially low $4 quota!
  const pollutedRecords = [
    { id: 'f2-leaked', at: t0 - 20 * 60e3, model: 'Gemini 4 Carbon', uncached: 50_000_000, cacheRead: 0, cacheWrite: 0, output: 0 }, // inside foreign span -> filtered!
    { id: 'local-tiny', at: t0 - 5 * 60e3, model: 'Gemini 4 Carbon', uncached: 500_000, cacheRead: 0, cacheWrite: 0, output: 0 }, // $2 local
  ];
  const groupsAtT0 = [
    {
      id: 'gemini',
      name: 'Gemini Models',
      windows: {
        '5h': { available: true, remaining: 0.60, resetAt: reset5h, disabled: false },
        weekly: { available: true, remaining: 0.50, resetAt: resetWeekly, disabled: false },
      },
    },
    {
      id: '3p',
      name: 'Claude and GPT models',
      windows: {
        '5h': { available: true, remaining: 0.80, resetAt: reset5h, disabled: false },
        weekly: { available: true, remaining: 0.70, resetAt: reset3p, disabled: false },
      },
    },
  ];
  const beforeRecal = await estimator.estimate({ scope: sharedAcct, groups: groupsAtT0, records: pollutedRecords, now: t0 });
  // Foreign 50M record was excluded; only local $2 / 0.50 = $4.00 shows family-shared under-estimation
  assert.equal(beforeRecal.groups[0].windows.weekly.usedCostUsd, 2);
  assert.equal(beforeRecal.groups[0].windows.weekly.totalQuotaUsd, 4);

  // User clicks Recalibrate -> resets all active windows across Gemini and 3p
  const recalRes = await estimator.recalibrate({ scope: sharedAcct, groups: groupsAtT0, now: t0 });
  assert.equal(recalRes.ok, true);
  assert.ok(recalRes.baselines['gemini:5h']);
  assert.ok(recalRes.baselines['gemini:weekly']);
  assert.ok(recalRes.baselines['3p:5h']);
  assert.ok(recalRes.baselines['3p:weekly']);

  const rightAfter = await estimator.estimate({ scope: sharedAcct, groups: groupsAtT0, records: pollutedRecords, now: t0 + 1000 });
  assert.equal(rightAfter.groups[0].windows.weekly.calibrated, false);
  assert.equal(rightAfter.groups[0].windows.weekly.reason, 'recalibrated-waiting');
  assert.equal(rightAfter.groups[0].windows.weekly.recalibratedAt, new Date(t0).toISOString());
  assert.equal(rightAfter.groups[1].windows.weekly.reason, 'recalibrated-waiting');

  // Subsequent local usage after t0: $10 Carbon drops weekly from 50% -> 45% (5% post-baseline delta => $200 pool!)
  const postRecalRecords = [
    ...pollutedRecords,
    { id: 'post-recal-1', at: t0 + 120e3, model: 'Gemini 4 Carbon', uncached: 2_500_000, cacheRead: 0, cacheWrite: 0, output: 0 }, // $10
  ];
  const groupsAfterSpend = [
    {
      ...groupsAtT0[0],
      windows: {
        '5h': { available: true, remaining: 0.40, resetAt: reset5h, disabled: false }, // 60% -> 40% = 20% delta => $10 / 0.20 = $50 pool!
        weekly: { available: true, remaining: 0.45, resetAt: resetWeekly, disabled: false }, // 50% -> 45% = 5% delta => $10 / 0.05 = $200 pool!
      },
    },
    groupsAtT0[1],
  ];
  const recovered = await estimator.estimate({ scope: sharedAcct, groups: groupsAfterSpend, records: postRecalRecords, now: t0 + 180e3 });
  assert.equal(recovered.groups[0].windows['5h'].totalQuotaUsd, 50);
  assert.equal(recovered.groups[0].windows['5h'].remainingQuotaUsd, 20);
  assert.equal(recovered.groups[0].windows.weekly.totalQuotaUsd, 200);
  assert.equal(recovered.groups[0].windows.weekly.remainingQuotaUsd, 90);

  // Next weekly reset automatically expires the old baseline
  const nextWeekNow = Date.parse(resetWeekly) + 60e3;
  const nextWeekReset = new Date(nextWeekNow + WINDOW_MS.weekly).toISOString();
  const nextCycle = await estimator.estimate({
    scope: sharedAcct,
    groups: [{
      ...groupsAtT0[0],
      windows: {
        '5h': { available: true, remaining: 1.0, resetAt: new Date(nextWeekNow + WINDOW_MS['5h']).toISOString(), disabled: false },
        weekly: { available: true, remaining: 1.0, resetAt: nextWeekReset, disabled: false },
      },
    }],
    records: postRecalRecords,
    now: nextWeekNow,
  });
  assert.equal(nextCycle.groups[0].windows.weekly.recalibratedAt, null);
  assert.equal(nextCycle.groups[0].windows.weekly.totalQuotaUsd, 200);
  assert.equal(nextCycle.groups[0].windows.weekly.calibrationSource, 'prior-window');
  await estimator.writeQueue;
});
