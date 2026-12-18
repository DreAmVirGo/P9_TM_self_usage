'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  pricingDefaults, validatePricing, newPriceRule, pricePlan, minorUnits, matchOffers, checkedMarket,
  calculatePrice, parseOfferFile, guideForFinish, publicGuide, pricingItem, priceEligibility,
  previewPrices, readStock, pricingApi, savePrices, filterDraft, stockAccess, pricingReport,
} = require('../p9-manabase.user.js');

const meta = {
  currency: 'GBP', currency_confirmed: true, languages: [{ name: 'English', id: 1 }],
  strategy_countries: { GB: 'United Kingdom', FR: 'France' }, settings: { indicator: 'low', min_price: '0.10' },
};
const defaults = () => pricingDefaults(22, meta);
const validate = config => validatePricing(config, 22, meta.currency, meta.strategy_countries);
const draft = {
  id: 1, name: 'Test card', status: 'draft', cm_product_id: 123, cm_article_id: null,
  condition: 'NM', quantity: 1, language_id: 1, foil: false, signed: false, altered: false,
  playset: false, rarity: 'Rare', price: '9.00', guide: '0.65', expansion: 'Test Set',
};
const item = (overrides = {}) => ({ ...pricingItem(draft, meta, 'draft'), ...overrides });
const offer = (price, overrides = {}) => ({
  seller: 'Example', country: 'GB', commercial: 1, rating: 2, sales: 2000, quantity: 1, condition: 'NM',
  price, ...overrides,
});
const market = (offers, extra = {}) => new Map([['GB', { offers, ...extra }]]);
function evaluate(config, card, quotes = [], root = config.active) {
  validate(config);
  return calculatePrice(pricePlan(config, root), card, market(quotes));
}

test('the two UK profiles use independent case-insensitive exclusions, reputation, type and sales', () => {
  const cfg = defaults();
  const [pro, all] = cfg.competitors;
  pro.blacklist = ' Other,\n Example， Excluded ; someone ';
  all.blacklist = 'Allowed';
  const quotes = [
    offer('1.10', { seller: 'EXAMPLE' }), offer('1.20', { seller: 'Allowed', commercial: 2 }),
    offer('1.30', { seller: 'Private', commercial: 0, sales: 0, rating: 4 }),
    offer('1.40', { seller: 'New', sales: 1999 }), offer('1.50', { seller: 'LowRated', rating: 5 }),
    offer('1.60', { seller: 'Unrated', rating: 0 }), offer('1.70', { seller: 'France', country: 'FR' }),
  ];
  const result = evaluate(cfg, item(), quotes);
  assert.equal(result.trace.get('pro15').cents, 118);
  assert.equal(result.trace.get('all20').cents, 108);
  assert.equal(result.cents, 118);
  assert.match(result.trace.get('pro15').detail, /1\/7/);
  assert.match(result.trace.get('all20').detail, /3\/7/);
});

test('the higher result can come from the all-seller percentile and does not depend on input order', () => {
  const cfg = defaults();
  const quotes = Array.from({ length: 11 }, (_, i) => offer(`${i + 1}.00`, { commercial: i === 0 ? 1 : 0 }));
  const result = evaluate(cfg, item(), quotes.reverse());
  assert.equal(result.trace.get('pro15').cents, 98);
  assert.equal(result.trace.get('all20').cents, 298);
  assert.equal(result.cents, 298);
  cfg.rules[0].inputs.reverse();
  assert.equal(evaluate(cfg, item(), quotes).cents, 298);
});

test('rank, percentile and mean of cheapest percentage are distinct, including small pools and endpoints', () => {
  const cfg = defaults();
  const rule = cfg.rules[1];
  cfg.active = rule.id;
  const quotes = ['8', '1', '2', '4', '5', '6'].map(price => offer(price));
  const cents = () => evaluate(cfg, item(), quotes).cents;
  rule.position = 20;
  assert.equal(cents(), 198);
  rule.selection = 'cheapestMean';
  assert.equal(cents(), 148);
  rule.selection = 'rank';
  rule.position = 9;
  assert.equal(cents(), 798);
  rule.selection = 'percentile';
  rule.position = 0;
  assert.equal(cents(), 98);
  rule.position = 100;
  assert.equal(cents(), 798);
  rule.minMatches = 7;
  assert.equal(cents(), null);
});

test('reject mismatched language, finish, attributes, lower grades and own listings before counting', () => {
  const cfg = defaults();
  const p = pricePlan(cfg, cfg.active).competitors.get('all');
  const quotes = [
    offer(1, { foil: true }), offer(2, { language_id: 2 }), offer(3, { signed: true }),
    offer(4, { altered: true }), offer(5, { condition: 'LP' }), offer(6, { playset: true }),
    offer(7, { own: true }), offer(8, { id: 555 }), offer(9, { condition: 'MT' }),
    offer(10, { condition: 'EX', quantity: 3 }), offer(11, { condition: 'EX', quantity: 5 }),
  ];
  const card = item({ condition: 'EX', article_id: 555 });
  assert.deepEqual(matchOffers(quotes, p, card).map(o => o.cents), [900, 1000, 1100]);
  p.exactCondition = true;
  p.onePerSeller = true;
  assert.deepEqual(matchOffers(quotes, p, card).map(o => o.cents), [1000]);
  p.minQuantity = 4;
  assert.deepEqual(matchOffers(quotes, p, card).map(o => o.cents), [1100]);
});

test('multi-country filtering deduplicates article IDs and refuses to assume a failed country was empty', () => {
  const cfg = defaults();
  cfg.competitors[0].countries = ['GB', 'FR'];
  cfg.active = 'pro15';
  const plan = pricePlan(validate(cfg), cfg.active);
  const quotes = market([offer(3, { id: 8 }), offer(3, { id: 8 })]);
  assert.equal(calculatePrice(plan, item(), quotes).cents, null);
  quotes.set('FR', { offers: [offer(1, { id: 5, country: 'FR' })] });
  const result = calculatePrice(plan, item(), quotes);
  assert.equal(result.cents, 98);
  assert.match(result.trace.get('pro15').detail, /2\/3/);
  assert.deepEqual([...plan.countries], ['GB', 'FR']);
});

test('arbitrary guide inputs and nested comparisons support MAX/MIN/percentile/mean/median', () => {
  const cfg = defaults();
  const rule = cfg.rules[0];
  rule.inputs = ['pro15', 'all20', 'cm:avg7', 'cm:low', 'trend120'];
  const card = item({ guides: { avg7: '3.15', low: '0.40', trend: '2.00', avg30: '9.00' } });
  const result = () => evaluate(cfg, card, [offer('2.02')]).cents;
  assert.equal(result(), 315);
  rule.operation = 'min';
  assert.equal(result(), 40);
  rule.operation = 'median';
  assert.equal(result(), 200);
  rule.operation = 'mean';
  assert.equal(result(), 199);
  rule.operation = 'percentile';
  rule.percentile = 80;
  assert.equal(result(), 240);
  const nested = { ...newPriceRule('final', 'Final', 'compare'), inputs: ['listing', 'cm:avg30', 'cm:low'], operation: 'max' };
  cfg.rules.push(nested);
  cfg.active = nested.id;
  assert.equal(result(), 900);
  assert.deepEqual([...pricePlan(cfg, cfg.active).guides].sort(), ['avg30', 'avg7', 'low', 'trend']);
});

test('a missing reference never becomes a floor and ignoring absent inputs is explicit', () => {
  const cfg = defaults();
  assert.equal(evaluate(cfg, item(), []).cents, null);
  const quotes = [offer('5', { commercial: 0 })];
  assert.equal(evaluate(cfg, item(), quotes).cents, null);
  cfg.rules[0].requireAll = false;
  const result = evaluate(cfg, item(), quotes);
  assert.equal(result.cents, 498);
  assert.equal(result.partial, true);
  assert.equal(evaluate(cfg, item(), []).cents, null);
  assert.equal(evaluate(cfg, item(), quotes, 'trend120').cents, null);
});

test('condition, percentage, fixed offset and rounding precede the final rarity/finish floor once', () => {
  const cfg = defaults();
  cfg.active = 'trend120';
  const trend = cfg.rules.at(-1);
  Object.assign(trend, { condition: true, percent: '125.00', offset: '-0.02', round: 5 });
  const rare = cfg.floors.find(row => row.rarity === 'Rare');
  rare.regular = '0.45';
  rare.foil = '1.17';
  const card = item({ guides: { trend: '1.00' }, condition: 'EX', rarity: ' RARE ' });
  assert.equal(evaluate(cfg, card).cents, 110);
  const foil = evaluate(cfg, { ...card, foil: true });
  assert.equal(foil.cents, 117);
  assert.equal(foil.beforeFloor, 110);
  assert.equal(foil.floored, true);
  cfg.floors[0].foil = '1.80';
  assert.equal(evaluate(cfg, { ...card, foil: true, rarity: 'Unknown' }).cents, 180);
  assert.equal(evaluate(cfg, { ...card, foil: true, rarity: 'Common' }).cents, 180);
  cfg.floors.find(row => row.rarity === 'Radiance').foil = '2.40';
  assert.equal(evaluate(cfg, { ...card, foil: true, rarity: 'Radiance' }).cents, 240);
  assert.equal(evaluate(cfg, { ...card, rarity: '' }).cents, null);
  cfg.rules[0].inputs = ['trend120', 'cm:trend'];
  cfg.rules[0].percent = 200;
  assert.equal(evaluate(cfg, { ...card, foil: true }, [], 'listing').cents, 220);
});

test('use decimal minor units and block invalid amounts, cycles, wrong currencies and duplicate inputs', () => {
  assert.equal(minorUnits('2.30'), 230);
  assert.equal(minorUnits('-0.02'), -2);
  for (const wrong of ['', null, '1.234', '2e3', 'abc', '100000.01', [], true, Infinity]) assert.equal(minorUnits(wrong), null);
  const bad = [
    cfg => { cfg.rules[0].inputs = ['listing', 'pro15']; },
    cfg => { cfg.rules[0].inputs = ['pro15', 'pro15']; },
    cfg => { cfg.rules[1].source = 'compare'; cfg.rules[1].inputs = ['listing', 'cm:avg1']; },
    cfg => { cfg.rules[0].inputs.push('missing'); },
    cfg => { cfg.rules[0].inputs.push('cm:invalid'); },
    cfg => { cfg.rules[1].profile = 'deleted'; },
    cfg => { cfg.game = '1'; }, cfg => { cfg.currency = 'EUR'; },
    cfg => { cfg.rules[2].percent = 0; }, cfg => { cfg.rules[2].position = 101; },
    cfg => { cfg.rules[1].offset = '1.005'; }, cfg => { cfg.competitors[0].countries = ['XX']; },
    cfg => { cfg.floors[0].foil = ''; }, cfg => { cfg.floors[2].rarity = 'RARE'; },
    cfg => { cfg.floors[3].regular = '-0.01'; }, cfg => { cfg.conditions.NM = 0; },
    cfg => { cfg.gbpRate = 'not a rate'; }, cfg => { cfg.active = 'missing'; },
  ];
  for (const mutate of bad) {
    const cfg = defaults();
    mutate(cfg);
    assert.throws(() => validate(cfg), Error);
  }
});

test('flag the 15-offer window and incomplete API responses, enforce strict mode on request', () => {
  const cfg = defaults();
  const raw = {
    currency: 'GBP', currency_confirmed: true,
    filters: { language_id: 1, foil: false, condition: 'ALL', signed: false, altered: false },
    market: { country: 'GB', capped: false, skipped: 0, offers: Array.from({ length: 15 }, () => offer(1)) },
  };
  const calculate = input => calculatePrice(pricePlan(cfg, cfg.active), item(), new Map([['GB', checkedMarket(input, item(), 'GB')]]));
  assert.equal(calculate(raw).limited, true);
  assert.equal(calculate(raw).cents, 98);
  const capped = { ...raw, market: { ...raw.market, capped: true, offers: [offer(1)] } };
  assert.equal(calculate(capped).incomplete, true);
  cfg.strictMarket = true;
  assert.equal(calculate(raw).cents, null);
  assert.equal(calculate(capped).cents, null);
  cfg.strictMarket = false;
  for (const delta of [{ currency: 'EUR' }, { currency_confirmed: false }, { filters: { ...raw.filters, foil: true } },
    { market: { ...raw.market, country: 'FR' } }, { market: { ...raw.market, error: 'unavailable' } }]) {
    assert.equal(calculate({ ...raw, ...delta }).cents, null);
  }
});

test('use public Cardmarket guide by product and finish, never reuse a regular quote for a foil', async () => {
  const record = { idProduct: 123, avg1: 5.00, 'low-foil': 1.01, 'trend-foil': 4.25, trend: 3.00 };
  assert.deepEqual(guideForFinish(record, true, 0.8), { trend: '3.40', low: '0.81' });
  assert.deepEqual(guideForFinish(record, false, 1), { trend: '3.00', avg1: '5.00' });
  const calls = [];
  const download = async url => {
    calls.push(url);
    return url.endsWith('.xml') ? "<Cube time='2026-01-01'><Cube currency='GBP' rate='0.85'/></Cube>"
      : JSON.stringify({ createdAt: '2026-01-01T00:00:00+0000', priceGuides: [record] });
  };
  const guide = await publicGuide(defaults(), download);
  assert.equal(guide.rate, 0.85);
  assert.equal(guide.entries.get(123).trend, 3);
  assert.equal((await publicGuide({ ...defaults(), gbpRate: '0.83' }, download)).rate, 0.83);
  assert.equal(calls.length, 2);
  assert.match(calls[0], /price_guide_22\.json$/);
});

test('a full snapshot can use more than 15 offers, excludes own seller and stays isolated from network prices', async () => {
  const cfg = defaults();
  cfg.strictMarket = true;
  const card = { product_id: 123, language_id: 1, foil: false, offers: [offer(0.02, { seller: 'Shop' }),
    ...Array.from({ length: 25 }, (_, i) => offer(i + 1, { seller: `Example ${i}` }))] };
  const file = { version: 1, asOf: new Date().toISOString(), currency: 'GBP', game: '22', ownSeller: 'SHOP', cards: [card] };
  const snapshot = parseOfferFile(file, '22', 'GBP');
  const entries = [{ item: item() }, { item: item({ foil: true }) }];
  await previewPrices(entries, cfg, {}, snapshot, new Map(), new AbortController(), () => {});
  assert.equal(entries[0].result.cents, 498);
  assert.equal(entries[0].result.limited, false);
  assert.equal(entries[1].result.cents, null);
  for (const override of [{ currency: 'EUR' }, { game: '1' }, { asOf: '2019-01-01' }, { cards: [card, card] }, { ownSeller: '' }]) {
    assert.throws(() => parseOfferFile({ ...file, ...override }, '22', 'GBP'));
  }
});

test('duplicate rows and multiple profiles share one lookup, with separate foil strategy and guide data', async () => {
  const cfg = defaults();
  cfg.foilRule = 'trend120';
  const calls = [];
  const api = { market: async (it, country) => {
    calls.push([it.product_id, it.foil, country]);
    return { offers: [offer(3)] };
  } };
  const entries = [{ item: item() }, { item: item({ id: 2 }) }, { item: item({ id: 3, foil: true, guides: { trend: '0.90' } }) }];
  await previewPrices(entries, cfg, api, null, new Map(), new AbortController(), () => {});
  assert.deepEqual(calls, [[123, false, 'GB']]);
  assert.deepEqual(entries.map(e => e.result.cents), [298, 298, 108]);
});

test('a rate limit stops the preview without converting missing prices into new prices', async () => {
  const entries = [{ item: item() }, { item: item() }];
  const api = { market: async () => { throw Object.assign(new Error('rate limited'), { status: 429 }); } };
  await assert.rejects(previewPrices(entries, defaults(), api, null, new Map(), new AbortController(), () => {}), /rate limited/);
  assert.equal(entries.some(e => !!e.result), false);
});

test('stock pagination checks completeness and duplicate row identities', async () => {
  const rows = [{ source: 'cardmarket', id: 8 }, { source: 'local', id: 8 }];
  const api = { stock: async ({ page }) => ({ total: 2, page, pages: 2, items: [rows[page - 1]] }) };
  assert.deepEqual(await readStock(api, { page: 1 }, true), rows);
  assert.deepEqual(await readStock(api, { page: 2 }, false), [rows[1]]);
  rows[1] = rows[0];
  await assert.rejects(readStock(api, { page: 1 }, true), /重复/);
});

test('draft scope respects all filtered rows beyond the rendered page and refuses hidden ambiguous selections', () => {
  const fields = { 'ls-filter': { value: 'Test Set' }, 'ls-finish-filter': { value: 'all' }, 'ls-status-filter': { value: 'all' },
    'ls-selected-count': { textContent: '2 selected' }, 'ls-select-all': { checked: true } };
  const root = { querySelector: s => fields[s.slice(1)], querySelectorAll: () => [{ closest: () => ({ dataset: { id: '1' } }) }] };
  const rows = [draft, { ...draft, id: 2, price: null }, { ...draft, id: 3, expansion: 'Other', status: 'listed' }];
  assert.equal(filterDraft(rows, root, 'selected').length, 2);
  fields['ls-select-all'].checked = false;
  assert.throws(() => filterDraft(rows, root, 'selected'), /隐藏/);
  fields['ls-status-filter'].value = 'unpriced';
  assert.deepEqual(filterDraft(rows, root, 'filtered').map(i => i.id), [2]);
  assert.equal(filterDraft(rows, root, 'all').length, 2);
});

test('invalid, already listed, signed, altered and unconfirmed stock rows are excluded', () => {
  for (const overrides of [{ status: 'unknown' }, { cm_article_id: 5 }, { status: 'listed' }, { signed: true },
    { altered: true }, { playset: true }, { quantity: 0 }, { product_id: null }, { language_id: undefined },
    { currency: 'EUR' }, { source: 'cardmarket', game_id: 22, sealed: false, version: null }]) {
    assert.ok(priceEligibility(item(overrides), 22, 'GBP'));
  }
  assert.equal(priceEligibility(item(), 22, 'GBP'), '');
});

const controls = { ready: () => true, progress: () => {} };
const makeEntry = (data = draft, scope = 'draft') => ({
  item: pricingItem(data, meta, scope), result: { cents: 678 }, selected: true, previewed: Date.now(),
});

test('write only prices, group equal drafts and verify a lost response without a second PATCH', async () => {
  const items = [draft, { ...draft, id: 2 }].map(r => ({ ...r }));
  const entries = items.map(row => makeEntry(row));
  const requests = [];
  const api = pricingApi({ dataset: { game: '22', csrf: 'fixture' } }, async (path, init) => {
    assert.equal(path, '/listing/api/batches/7/items');
    assert.equal(init.headers['X-Lister-Game'], '22');
    requests.push(init.method);
    if (init.method === 'PATCH') {
      assert.equal(init.headers['X-CSRFToken'], 'fixture');
      assert.deepEqual(JSON.parse(init.body), { ids: [1, 2], changes: { price: '6.78' } });
      for (const row of items) row.price = '6.78';
      throw new Error('dropped response');
    }
    return Response.json({ items, batch: { id: 7 } });
  });
  const count = await savePrices(entries, { meta, batch: { id: 7 } }, api, controls);
  assert.equal(count, 2);
  assert.deepEqual(requests, ['GET', 'PATCH', 'GET']);
  assert.ok(entries.every(e => e.saved && !e.selected));
  await assert.rejects(savePrices(entries, { meta, batch: { id: 7 } }, api, controls), /写入条件/);
});

test('skip stale drafts, changed quantities and expired previews without a write', async () => {
  for (const diff of [{ price: '8.00' }, { condition: 'EX' }, { quantity: 2 }, { status: 'listed' }, { cm_product_id: 321 }, {}]) {
    const entry = makeEntry();
    if (!Object.keys(diff).length) entry.previewed -= 1900000;
    const api = { game: '22', draft: async () => [{ ...draft, ...diff }], saveDraft: () => assert.fail('wrote stale row') };
    assert.equal(await savePrices([entry], { meta, batch: { id: 7 } }, api, controls), 0);
    assert.ok(entry.failure);
  }
});

test('ordered fallbacks only flag alternatives that are actually used', () => {
  const cfg = defaults();
  const priority = { ...newPriceRule('priority', 'First valid rule', 'compare'), operation: 'first',
    inputs: ['listing', 'trend120', 'cm:avg7'] };
  cfg.rules.push(priority);
  cfg.active = 'priority';
  const card = item({ guides: { trend: '2.00', avg7: '8.00' } });
  const normal = evaluate(cfg, card, [offer('3.00')]);
  assert.equal(normal.cents, 298);
  assert.equal(normal.fallback, false);
  const backup = evaluate(cfg, card);
  assert.equal(backup.cents, 240);
  assert.equal(backup.fallback, true);
  assert.match(backup.trace.get('priority').detail, /#2/);
  assert.equal(evaluate(cfg, item({ guides: { avg7: '8.00' } })).cents, 800);
  assert.equal(evaluate(cfg, item()).cents, null);
  priority.inputs = ['cm:avg7', 'listing'];
  const primary = calculatePrice(pricePlan(cfg, cfg.active), card, market([offer(5)], { limited: true, incomplete: true }));
  assert.equal(primary.limited, false);
  assert.equal(primary.cents, 800);
  assert.equal(primary.fallback, false);
});

test('the pricing report keeps multiple strategies, protects spreadsheet text and leaves skipped prices blank', () => {
  const cfg = defaults();
  cfg.rules[1].name = 'Example, "Pro"';
  cfg.rules[0].inputs.push('trend120', 'cm:avg7');
  const plan = pricePlan(cfg, cfg.active);
  const card = item({ name: '  =1+2', guides: { trend: '0.05', avg7: '0.09' } });
  const result = calculatePrice(plan, card, market([offer(0.03)], { limited: true }));
  const csv = pricingReport([{ item: card, result, plan, previewed: Date.now() },
    { item: item({ name: 'Plain card' }), blocked: 'invalid' }]);
  const [columns, first, second] = csv.split('\r\n');
  assert.ok(columns.startsWith('\uFEFFsource,'));
  assert.doesNotMatch(columns, /\bindex\b/);
  assert.match(columns, /"price \| Example, ""Pro"" \[pro15\]"/);
  assert.match(columns, /price \| CM AVG 7 \[cm:avg7\]/);
  assert.match(first, /,'  =1\+2,/);
  assert.match(first, /GBP,9\.00,0\.10,0\.10,Listing Strategy,proposed,minimum applied \/ low-price sample,/);
  assert.ok(first.endsWith(',0.01,0.01,0.06,0.09,0.09'));
  assert.match(second, /GBP,9\.00,,,,invalid,/);
  assert.doesNotMatch(csv, /ExampleSeller|blacklist|location/);
});

test('no live stock control means read only even for staff who can manage local inventory', () => {
  const fields = {};
  const root = { dataset: { manage: 'yes' }, querySelector: s => fields[s] };
  assert.equal(stockAccess(root).live, false);
  assert.equal(stockAccess(root).local, true);
  assert.match(stockAccess(root).message, /只读/);
  fields['#stock-edit-toggle'] = { textContent: 'Enable live editing' };
  assert.equal(stockAccess(root).live, false);
  fields['#stock-edit-toggle'].textContent = 'Turn off';
  fields['#stock-edit-state'] = { textContent: 'Live Cardmarket editing on until 22:00' };
  assert.equal(stockAccess(root).live, true);
  fields['#stock-edit-toggle'].disabled = true;
  assert.equal(stockAccess(root).live, false);
  root.dataset.manage = 'no';
  assert.equal(stockAccess(root).local, false);
});

test('a known printing with blank rarity uses Other, and an unresolved printing cannot bypass configured floors', async () => {
  const cfg = defaults();
  cfg.active = 'trend120';
  cfg.floors[0].foil = '0.78';
  cfg.floors.find(r => r.rarity === 'Rare').foil = '1.20';
  const api = {
    expansions: async () => [{ id: 4, name: 'Test Set' }],
    setRarities: async () => new Map([[123, ''], [124, 'Rare']]),
  };
  const entries = [123, 124, 125].map(product_id => ({
    item: item({ product_id, rarity: null, foil: true, guides: { trend: '0.20' } }),
  }));
  await previewPrices(entries, cfg, api, null, new Map(), new AbortController(), () => {});
  assert.deepEqual(entries.map(e => e.result.cents), [78, 120, null]);
  assert.equal(pricingItem({ ...draft, rarity: '' }, meta, 'draft').rarity, 'Other');
});

test('cancelling a loading market frees the queue and does not cache a failure', async () => {
  const abort = new AbortController(), cache = new Map();
  const entries = [{ item: item() }];
  const api = { market: async () => {
    setImmediate(() => abort.abort());
    return { loading: true, error: 'waiting' };
  } };
  await assert.rejects(previewPrices(entries, defaults(), api, null, cache, abort, () => {}), { name: 'AbortError' });
  assert.equal(cache.size, 0);
  assert.equal(entries[0].result, undefined);
  api.market = async () => ({ offers: [offer('1.57')] });
  await previewPrices(entries, defaults(), api, null, cache, new AbortController(), () => {});
  assert.equal(entries[0].result.cents, 155);
});

test('local stock edits preserve the native fields and stop if comments were changed elsewhere', async () => {
  const row = { ...draft, game_id: 22, product_id: 123, source: 'local', sealed: false, language: 'English',
    location: 'Test shelf', comments: 'Keep this note', currency: 'GBP', guide: { trend: '4.00' } };
  const entry = makeEntry(row, 'stock');
  const writes = [];
  const api = pricingApi({ dataset: { game: '22', csrf: 'fixture' } }, async (path, init) => {
    if (init.method === 'PATCH') {
      writes.push(path);
      const data = JSON.parse(init.body);
      assert.deepEqual(data, { price: '6.78', quantity: 1, language_id: 1, condition: 'NM', foil: false, signed: false,
        altered: false, currency: 'GBP', location: 'Test shelf', comments: 'Keep this note' });
      row.price = data.price;
      return Response.json({ saved: true });
    }
    return Response.json({ items: [row], page: 1, pages: 1, total: 1 });
  });
  assert.equal(await savePrices([entry], { meta }, api, controls), 1);
  const stale = makeEntry(row, 'stock');
  stale.result.cents = 250;
  row.comments = 'Changed';
  assert.equal(await savePrices([stale], { meta }, api, controls), 0);
  assert.deepEqual(writes, ['/stock/api/local/1']);
});

test('a failed lookup is never priced as zero and only an explicit alternative can replace it', async () => {
  const cfg = defaults();
  const api = { market: async () => { throw new Error('offline'); } };
  const entries = [{ item: item({ guides: { trend: '2.00' } }) }];
  const preview = () => previewPrices(entries, cfg, api, null, new Map(), new AbortController(), () => {});
  await preview();
  assert.equal(entries[0].result.cents, null);
  assert.match(entries[0].result.trace.get('pro15').reason, /offline/);
  cfg.rules[0].operation = 'first';
  cfg.rules[0].inputs.push('trend120');
  await preview();
  assert.equal(entries[0].result.cents, 240);
  assert.equal(entries[0].result.fallback, true);
});

test('live API sends version and price only, and a failed read-back interrupts subsequent writes', async () => {
  const row = { ...draft, game_id: 22, product_id: 123, source: 'cardmarket', sealed: false, language: 'English',
    article_id: 98, version: 'test-v1', currency: 'GBP', guide: { trend: '4.00' } };
  const entries = [makeEntry(row, 'stock'), makeEntry({ ...row, id: 2, article_id: 99 }, 'stock')];
  const writes = [];
  const api = pricingApi({ dataset: { game: '22', csrf: 'fixture' } }, async (path, init) => {
    assert.equal(init.headers['X-Stock-Game'], '22');
    if (init.method === 'PATCH') {
      writes.push(path);
      assert.deepEqual(JSON.parse(init.body), { version: 'test-v1', changes: { price: '6.78' }, confirmed: true });
      return Response.json({ saved: true });
    }
    return Response.json({ items: [row], page: 1, pages: 1, total: 1 });
  });
  await assert.rejects(savePrices(entries, { meta }, api, controls), /停止/);
  assert.deepEqual(writes, ['/stock/api/cardmarket/1/listing']);
  assert.ok(entries[0].failure);
  assert.equal(entries[1].saved, undefined);
});
