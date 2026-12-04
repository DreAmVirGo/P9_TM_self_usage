const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { isLegacyRedirect, nativeStockHandler } = require('../p9-tcgpowertools.user.js');
const source = fs.readFileSync(require.resolve('../p9-tcgpowertools.user.js'), 'utf8');
const legacySource = fs.readFileSync(require.resolve('../../tcgpowertools-block-redirect/tcgpowertools-stay-on-legacy.user.js'), 'utf8');
const KEYS = { stock: 'p9.tcg.tools.stockCooldownBypass', legacy: 'p9.tcg.tools.stayOnLegacy', auto: 'p9.tcg.tracking.autoRefresh', shipping: 'p9.tcg.tools.shippingColumn' };
const settle = () => new Promise(resolve => setTimeout(resolve, 15));

function sharedStorage() {
  const values = new Map();
  const listeners = new Map();
  return {
    values,
    GM_getValue: key => values.get(key),
    GM_setValue(key, value) {
      const previous = values.get(key);
      values.set(key, value);
      if (previous !== value) for (const listener of listeners.get(key) || []) listener(key, previous, value, true);
    },
    GM_addValueChangeListener(key, listener) {
      if (!listeners.has(key)) listeners.set(key, []);
      listeners.get(key).push(listener);
    },
  };
}

function runtime({ origin = 'https://app.tcgpowertools.com', pathname = origin === 'https://new.tcgpowertools.com' ? '/' : '/stock-pricing', shared, local = {}, callback = async () => {}, dialog = false, ariaButton = false, isolatedWindow = false, hostileExport = false, mounted = false, orderTable = false, scriptSource = source, fetchedAt = Date.now() - 60000 } = {}) {
  const attributes = new Map([['aria-disabled', 'true']]);
  const classes = new Set(['Mui-disabled']);
  const button = {
    disabled: true, isConnected: true, style: { pointerEvents: 'none' },
    classList: { contains: name => classes.has(name), remove: name => classes.delete(name), toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); } },
    getAttribute: name => attributes.get(name) ?? null,
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: name => attributes.delete(name),
    __reactProps$fixture: { disabled: true, style: { pointerEvents: 'none' }, onClick: callback },
  };
  if (ariaButton) {
    delete button.disabled;
    delete button.__reactProps$fixture.disabled;
    button.__reactProps$fixture['aria-disabled'] = true;
  }
  const storage = new Map(Object.entries(local));
  const navigation = new Map();
  const requests = [];
  const observers = [];
  const intervals = [];
  const pageEvents = new EventTarget();
  // Exercise the mounted UI's lifecycle and handlers without a browser or API.
  // These elements model state only; real dialog/focus behavior is checked in Tabbit.
  const elements = new Map();
  const element = () => {
    const node = Object.assign(new EventTarget(), { hidden: false, dataset: {}, style: {}, focus() {}, classList: { toggle() {} } });
    node.getBoundingClientRect = () => ({ left: parseFloat(node.style.left) || 20, top: parseFloat(node.style.top) || 20, width: 170, height: 45 });
    return node;
  };
  const toolDialog = Object.assign(element(), {
    open: false, closes: 0,
    showModal() { this.open = true; },
    close() { this.open = false; this.closes += 1; },
  });
  const shadow = {
    set innerHTML(html) {
      for (const match of html.matchAll(/\bid="([^"]+)"/g)) elements.set(`#${match[1]}`, element());
      elements.set('dialog', toolDialog);
    },
    querySelector: selector => elements.get(selector),
  };
  class XHR extends EventTarget { open() {} send() {} }
  const originalOpen = XHR.prototype.open;
  const database = { config: () => ({ name: 'Powertools-v2' }), getItem: async () => ({ fetchedAtTimestamp: fetchedAt }), setItem() {} };
  const require = { c: { 91: { exports: { database } } }, m: {} };
  const render = (type, props, key) => ({ type, props, key });
  const renderer = { jsx: render, jsxs: render };
  const renders = [];
  const sortCalls = [];
  const fixtureOrders = [{ idOrder: 9900000001, shippingMethod: { name: 'Tracked 48' } }];
  const orderState = {
    orders: fixtureOrders, rawOrders: fixtureOrders, filteredOrders: fixtureOrders,
    selectedOrders: [9900000001], filters: { paid: true },
    setOrders() {}, setRawOrders() {},
    setFilteredOrders(value) { this.filteredOrders = value; renderTable(); },
  };
  const nativeTable = {
    className: 'picking-table', sortBy: 'datePaid', sortDirection: 'ASC',
    children: ['datePaid', 'buyer'].map(dataKey => render('Column', { dataKey })),
    sort(value) { sortCalls.push(value); Object.assign(this, value); renderTable(); },
  };
  function renderTable() {
    const props = { ...nativeTable, rowCount: orderState.filteredOrders.length, rowGetter: ({ index }) => orderState.filteredOrders[index] };
    // Use a bound callback as the native table does, independent of call context.
    props.sort = nativeTable.sort.bind(nativeTable);
    const result = renderer.jsx('Table', props);
    renders.push(result);
    return result;
  }
  if (orderTable) {
    require.c[92] = { exports: renderer };
    require.c[93] = { exports: { getState: () => orderState, setState() {} } };
  }
  if (hostileExport) require.c[2] = { exports: { foreignWindow: new Proxy({}, { get() { throw new Error('Cross-origin frame access blocked'); } }) } };
  const chunks = [];
  chunks.push = chunk => {
    const key = chunk[0][0];
    require.m[key] = chunk[1][key];
    require.c[key] = { exports: {} };
    chunk[1][key](require.c[key], require.c[key].exports, require);
  };
  const context = {
    ...(shared || {}),
    document: {
      body: mounted ? { append(node) { node.isConnected = true; } } : null,
      createElement: () => Object.assign(element(), { attachShadow: () => shadow }),
      addEventListener() {}, querySelector: () => button,
      querySelectorAll: () => dialog ? [{ getClientRects: () => [1] }] : [],
    },
    addEventListener: pageEvents.addEventListener.bind(pageEvents),
    MutationObserver: class { constructor(callback) { observers.push(callback); } observe() {} },
    setInterval: (callback, delay) => intervals.push({ callback, delay }),
    innerWidth: 1280, innerHeight: 800,
    location: { origin, pathname, assign(url) { this.assigned = url; }, replace(url) { this.replaced = url; } },
    history: { pushState(...args) { this.pushed = args; }, replaceState(...args) { this.replaced = args; } },
    navigation: { addEventListener: (type, listener) => { if (!navigation.has(type)) navigation.set(type, []); navigation.get(type).push(listener); } },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    XMLHttpRequest: XHR, URL, AbortController, console, setTimeout, clearTimeout,
    fetch: async (path) => { requests.push(path); return { ok: true, text: async () => JSON.stringify({ cardmarketUsername: 'FixtureSeller' }) }; },
    'webpackJsonppowertools-client': chunks,
  };
  context.window = context;
  context.top = context;
  context.self = context;
  if (isolatedWindow) { context.unsafeWindow = context; context.window = {}; }
  const originalFetch = context.fetch;
  vm.createContext(context);
  vm.runInContext(scriptSource, context);
  const navigate = (url, cancelable = true) => {
    const event = { destination: { url }, cancelable, prevented: false, preventDefault() { this.prevented = true; } };
    for (const listener of navigation.get('navigate') || []) listener(event);
    return event;
  };
  return {
    context, api: context.P9TCGPowerTools, button, requests, navigate, originalFetch, originalOpen, storage,
    toolDialog, intervals,
    renderer, renders, renderTable, nativeTable, sortCalls, orderState,
    click: id => elements.get(`#${id}`).dispatchEvent(new Event('click')),
    change(id, checked) { const input = elements.get(`#${id}`); input.checked = checked; input.dispatchEvent(new Event('change')); },
    input: id => elements.get(`#${id}`),
    mutate: () => observers.forEach(callback => callback([])),
    route(path) {
      context.location.pathname = path;
      for (const callback of navigation.get('navigatesuccess') || []) callback();
      pageEvents.dispatchEvent(new Event('popstate'));
    },
  };
}

test('direct restricted new-app URLs return home before mounting or installing request hooks', () => {
  for (const pathname of ['/pricing-settings', '/stock-pricing', '/orders', '/taxation', '/account', '/inventoryTransactions']) {
    const r = runtime({ origin: 'https://new.tcgpowertools.com', pathname, mounted: true });
    assert.equal(r.context.location.replaced, 'https://new.tcgpowertools.com/');
    assert.equal(r.api, undefined);
    assert.equal(r.requests.length, 0);
    assert.equal(r.context.fetch, r.originalFetch);
  }
  const legacy = runtime({ pathname: '/orders', mounted: true });
  assert.equal(legacy.context.location.replaced, undefined);
  assert.ok(legacy.api);
});

test('new-app navigation to a restricted URL is cancelled and returns home without blocking allowed pages', () => {
  const r = runtime({ origin: 'https://new.tcgpowertools.com' });
  for (const path of ['/listing-and-appraisal', '/exports', '/login-redirect', '/']) assert.equal(r.navigate(`https://new.tcgpowertools.com${path}`).prevented, false);
  assert.equal(r.context.location.replaced, undefined);
  assert.equal(r.navigate('https://new.tcgpowertools.com/orders?test=1').prevented, true);
  assert.equal(r.context.location.replaced, 'https://new.tcgpowertools.com/');
});

test('SPA pushState and replaceState cannot enter restricted new-app paths', () => {
  for (const method of ['pushState', 'replaceState']) {
    const r = runtime({ origin: 'https://new.tcgpowertools.com' });
    const prop = method === 'pushState' ? 'pushed' : 'replaced';
    r.context.history[method]({ allowed: true }, '', '/exports');
    assert.equal(r.context.history[prop][2], '/exports');
    r.context.history[method]({}, '', '/orders');
    assert.equal(r.context.location.replaced, 'https://new.tcgpowertools.com/');
    assert.equal(r.context.history[prop][2], '/exports');
  }
});

test('browser history entering a restricted route returns home while allowed routes remain usable', () => {
  const r = runtime({ origin: 'https://new.tcgpowertools.com', mounted: true });
  r.route('/exports');
  assert.equal(r.context.location.replaced, undefined);
  r.route('/taxation');
  assert.equal(r.context.location.replaced, 'https://new.tcgpowertools.com/');
});

test('manual version switching targets homepages and does not change legacy redirect preferences', () => {
  for (const origin of ['https://app.tcgpowertools.com', 'https://new.tcgpowertools.com']) {
    const r = runtime({ origin, mounted: true });
    r.click('switch-app');
    assert.equal(r.context.location.assigned, origin === 'https://app.tcgpowertools.com' ? 'https://new.tcgpowertools.com/' : 'https://app.tcgpowertools.com/');
    assert.equal(r.api.preferences().stayOnLegacy, true);
    assert.equal(r.requests.length, 0);
  }
});

test('redirect matching only targets the exact new-app login redirect', () => {
  for (const url of ['https://new.tcgpowertools.com/login-redirect?token=fictional', 'https://new.tcgpowertools.com/login-redirect/']) assert.equal(isLegacyRedirect(url), true);
  for (const url of ['https://new.tcgpowertools.com/orders', 'https://new.tcgpowertools.com.evil.example/login-redirect', 'https://app.tcgpowertools.com/login-redirect', 'invalid']) assert.equal(isLegacyRedirect(url), false);
});

test('legacy protection defaults on and honors live disable/enable without blocking unrelated navigation', () => {
  const r = runtime();
  assert.equal(r.api.preferences().stayOnLegacy, true);
  assert.equal(r.api.preferences().stockCooldownBypass, false);
  assert.equal(r.navigate('https://new.tcgpowertools.com/login-redirect').prevented, true);
  r.api.setPreference(KEYS.legacy, false);
  assert.equal(r.navigate('https://new.tcgpowertools.com/login-redirect').prevented, false);
  r.api.setPreference(KEYS.legacy, true);
  assert.equal(r.navigate('https://new.tcgpowertools.com/orders').prevented, false);
  assert.equal(r.navigate('https://new.tcgpowertools.com/login-redirect', false).prevented, false);
});

test('a preference changed on the new domain immediately changes legacy redirect protection', () => {
  const shared = sharedStorage();
  const old = runtime({ shared });
  const modern = runtime({ shared, origin: 'https://new.tcgpowertools.com' });
  modern.api.setPreference(KEYS.legacy, false);
  assert.equal(old.api.preferences().stayOnLegacy, false);
  assert.equal(old.navigate('https://new.tcgpowertools.com/login-redirect').prevented, false);
  modern.api.setPreference(KEYS.legacy, true);
  assert.equal(old.navigate('https://new.tcgpowertools.com/login-redirect').prevented, true);
});

test('existing order-refresh preferences migrate from local storage into shared script storage', () => {
  const shared = sharedStorage();
  runtime({ shared, local: { [KEYS.auto]: 'false' } });
  const modern = runtime({ shared, origin: 'https://new.tcgpowertools.com' });
  assert.equal(modern.api.preferences().autoRefresh, false);
});

test('the Shipping setting defaults on and disabling restores the native table and sort immediately', () => {
  const r = runtime({ pathname: '/orders', mounted: true, orderTable: true });
  assert.equal(r.api.preferences().shippingColumn, true);
  assert.equal(r.input('shipping-column').checked, true);
  assert.ok(r.renders.at(-1).props.children.some(column => column.props.dataKey === 'p9ShippingMethod'));
  const wrapper = r.renderer.jsx;
  const selected = r.orderState.selectedOrders;
  const filters = r.orderState.filters;
  for (let i = 0; i < 3; i += 1) r.renders.at(-1).props.sort({ sortBy: 'p9ShippingMethod', sortDirection: 'ASC' });
  assert.equal(r.nativeTable.sortBy, 'p9ShippingSpeed');
  r.change('shipping-column', false);
  assert.equal(r.api.preferences().shippingColumn, false);
  assert.equal(r.input('shipping-column').checked, false);
  assert.equal(r.storage.get(KEYS.shipping), 'false');
  assert.equal(r.renders.at(-1).props.children, r.nativeTable.children);
  assert.equal(r.renders.at(-1).props.sortBy, 'datePaid');
  assert.equal(r.sortCalls.at(-1).sortBy, 'datePaid');
  assert.equal(r.orderState.selectedOrders, selected);
  assert.equal(r.orderState.filters, filters);
  r.change('shipping-column', true);
  assert.ok(r.renders.at(-1).props.children.some(column => column.props.dataKey === 'p9ShippingMethod'));
  assert.equal(r.renderer.jsx, wrapper); // Repeated toggles never stack adapters.
  assert.deepEqual(r.requests, []);
});

test('a saved disabled Shipping setting leaves native columns and date sorting unchanged until enabled', () => {
  const r = runtime({ pathname: '/orders', mounted: true, orderTable: true, local: { [KEYS.shipping]: 'false' } });
  const native = r.renderer.jsx;
  const nativeShipping = { type: 'Column', props: { dataKey: 'shippingMethod', label: 'Shipping method', width: 600 } };
  r.nativeTable.children.push(nativeShipping);
  assert.equal(r.api.preferences().shippingColumn, false);
  assert.equal(r.input('shipping-column').checked, false);
  assert.equal(r.renderTable().props.children, r.nativeTable.children);
  r.nativeTable.sort({ sortBy: 'dateSent', sortDirection: 'DESC' });
  r.change('shipping-column', true);
  assert.notEqual(r.renderer.jsx, native);
  assert.equal(r.renders.at(-1).props.sortBy, 'dateSent');
  assert.equal(r.renders.at(-1).props.sortDirection, 'DESC');
  assert.equal(r.renders.at(-1).props.children.filter(column => column.props.dataKey === 'p9ShippingMethod').length, 1);
  r.change('shipping-column', false);
  assert.equal(r.renders.at(-1).props.sortBy, 'dateSent');
  assert.equal(r.renders.at(-1).props.children.at(-1), nativeShipping);
  assert.equal(r.renders.at(-1).props.children.at(-1).props.width, 600);
  assert.equal(r.sortCalls.length, 1);
  assert.deepEqual(r.requests, []);
});

test('the Shipping setting persists and synchronizes across tabs without enhancing the new domain', () => {
  const shared = sharedStorage();
  shared.GM_setValue(KEYS.shipping, false);
  const legacy = runtime({ pathname: '/orders', mounted: true, orderTable: true, shared });
  const modern = runtime({ origin: 'https://new.tcgpowertools.com', pathname: '/exports', mounted: true, orderTable: true, shared });
  const nativeModern = modern.renderer.jsx;
  modern.change('shipping-column', true);
  assert.equal(legacy.api.preferences().shippingColumn, true);
  assert.equal(legacy.input('shipping-column').checked, true);
  assert.ok(legacy.renders.at(-1).props.children.some(column => column.props.dataKey === 'p9ShippingMethod'));
  legacy.change('shipping-column', false);
  assert.equal(modern.input('shipping-column').checked, false);
  assert.equal(modern.renderer.jsx, nativeModern);
  assert.equal(runtime({ shared }).api.preferences().shippingColumn, false);
  assert.deepEqual([...legacy.requests, ...modern.requests], []);
});

test('the new domain installs no order request hooks or stock actions', async () => {
  const r = runtime({ origin: 'https://new.tcgpowertools.com' });
  assert.ok(r.api);
  assert.equal(r.context.fetch, r.originalFetch);
  assert.equal(r.context.XMLHttpRequest.prototype.open, r.originalOpen);
  await assert.rejects(r.api.refreshStock(), /not enabled on the new domain/);
  assert.equal(r.requests.length, 0);
});

test('cooldown switch unlocks the native button and disabling restores native disabled state', async () => {
  const r = runtime();
  r.api.setPreference(KEYS.stock, true);
  await settle();
  assert.equal(r.button.disabled, false);
  assert.equal(r.button.style.pointerEvents, 'auto');
  assert.equal(r.button.getAttribute('data-p9-cooldown-unlocked'), 'true');
  assert.deepEqual(r.requests, ['/api/user']);
  r.api.setPreference(KEYS.stock, false);
  assert.equal(r.button.disabled, true);
  assert.equal(r.button.style.pointerEvents, 'none');
  assert.equal(r.button.getAttribute('data-p9-cooldown-unlocked'), null);
});

test('cooldown bypass keeps native loading dialogs locked and does not override an expired cooldown', async () => {
  for (const options of [{ dialog: true }, { fetchedAt: Date.now() - 7200000 }, { pathname: '/orders' }]) {
    const r = runtime(options);
    r.api.setPreference(KEYS.stock, true);
    await settle();
    assert.equal(r.button.disabled, true);
    assert.equal(r.button.getAttribute('data-p9-cooldown-unlocked'), null);
  }
});

test('cooldown bypass supports the live site aria-disabled menuitem and restores it when disabled', async () => {
  const r = runtime({ ariaButton: true });
  r.api.setPreference(KEYS.stock, true);
  await settle();
  assert.equal(r.button.getAttribute('aria-disabled'), 'false');
  assert.equal(r.button.style.pointerEvents, 'auto');
  assert.equal('disabled' in r.button, false);
  r.api.setPreference(KEYS.stock, false);
  assert.equal(r.button.getAttribute('aria-disabled'), 'true');
  assert.equal(r.button.style.pointerEvents, 'none');
});

test('the native stock adapter reads the app runtime through unsafeWindow when the userscript window is isolated', async () => {
  const r = runtime({ ariaButton: true, isolatedWindow: true });
  r.api.setPreference(KEYS.stock, true);
  await settle();
  assert.equal(r.button.getAttribute('aria-disabled'), 'false');
  assert.equal(r.button.style.pointerEvents, 'auto');
});

test('unrelated cross-origin Window exports cannot break stock-module discovery', async () => {
  const r = runtime({ ariaButton: true, hostileExport: true });
  r.api.setPreference(KEYS.stock, true);
  await settle();
  assert.equal(r.button.getAttribute('aria-disabled'), 'false');
});

test('force refresh calls the native action once and suppresses simultaneous clicks', async () => {
  let finish;
  let calls = 0;
  const r = runtime({ callback: () => { calls += 1; return new Promise(resolve => { finish = resolve; }); } });
  const pending = r.api.refreshStock();
  await r.api.refreshStock();
  assert.equal(calls, 1);
  finish();
  await pending;
  assert.equal(r.requests.length, 0); // No extra direct stock request or duplicated native request.
});

test('a failed native refresh is not retried and force refresh is unavailable off the stock page', async () => {
  let calls = 0;
  const r = runtime({ callback: async () => { calls += 1; throw new Error('HTTP 429'); } });
  await assert.rejects(r.api.refreshStock(), /HTTP 429/);
  assert.equal(calls, 1);
  const other = runtime({ pathname: '/orders', callback: () => { calls += 1; } });
  await other.api.refreshStock();
  assert.equal(calls, 1);
});

test('opening the menu on every supported route schedules no recurring task or network request', async () => {
  for (const origin of ['https://app.tcgpowertools.com', 'https://new.tcgpowertools.com']) {
    const paths = origin === 'https://new.tcgpowertools.com' ? ['/', '/listing-and-appraisal', '/exports'] : ['/orders', '/stock-pricing', '/pricing-settings', '/listing-and-appraisal'];
    for (const pathname of paths) {
      const r = runtime({ origin, pathname, mounted: true });
      r.click('launch');
      r.click('menu-settings');
      r.mutate();
      r.route(pathname);
      await settle();
      assert.equal(r.toolDialog.open, true);
      assert.equal(r.toolDialog.closes, 0);
      assert.equal(r.intervals.length, 0);
      assert.equal(r.requests.length, 0);
    }
  }
});

test('a completed stock refresh cannot later close a reopened menu on stock or other pages', async () => {
  let finish;
  let calls = 0;
  const r = runtime({ mounted: true, callback: () => { calls += 1; return new Promise(resolve => { finish = resolve; }); } });
  r.click('launch');
  const refresh = r.api.refreshStock();
  assert.equal(r.toolDialog.open, false); // Yield to the native loading dialog once.
  finish();
  await refresh;
  r.click('launch');
  for (const path of ['/stock-pricing', '/pricing-settings', '/listing-and-appraisal', '/orders']) {
    r.route(path);
    r.mutate();
    await settle();
    assert.equal(r.toolDialog.open, true);
    assert.equal(r.toolDialog.closes, 1);
  }
  assert.equal(calls, 1);
  assert.equal(r.intervals.length, 0);
  assert.equal(r.requests.length, 0);
});

test('native page mutations and SPA navigation keep the cooldown control synchronized without polling', async () => {
  const r = runtime({ mounted: true, ariaButton: true });
  r.api.setPreference(KEYS.stock, true);
  await settle();
  r.click('launch');
  r.route('/pricing-settings');
  assert.equal(r.button.getAttribute('aria-disabled'), 'true');
  r.context.location.pathname = '/stock-pricing';
  r.mutate(); // Also handles SPA rendering when no Navigation API event is emitted.
  await settle();
  assert.equal(r.button.getAttribute('aria-disabled'), 'false');
  assert.equal(r.toolDialog.open, true);
  assert.equal(r.toolDialog.closes, 0);
  assert.equal(r.intervals.length, 0);
});

test('the native handler adapter fails closed when the site changes its event binding', () => {
  assert.throws(() => nativeStockHandler({}), /unavailable/);
  assert.throws(() => nativeStockHandler({ __reactProps$test: { onClick: null } }), /unavailable/);
});

test('the deprecated blocker update adopts the canonical identity and future update source', () => {
  const metadata = (text, name) => text.match(new RegExp(`^// @${name}\\s+(.+)$`, 'm'))?.[1];
  for (const name of ['name', 'namespace', 'updateURL', 'downloadURL']) {
    assert.equal(metadata(legacySource, name), metadata(source, name));
  }
  assert.equal(metadata(legacySource, 'name'), 'P9 TCGPowerTools');
  assert.equal(metadata(legacySource, 'version'), '1.2.4'); // Frozen migration release, newer than all 1.0.x blocker releases.
  assert.equal(metadata(legacySource, 'downloadURL'), 'https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-tcgpowertools/p9-tcgpowertools.user.js');
});

test('the deprecated update contains the full plugin and initializes independently on both domains', () => {
  for (const origin of ['https://app.tcgpowertools.com', 'https://new.tcgpowertools.com']) {
    const r = runtime({ origin, mounted: true, scriptSource: legacySource });
    assert.equal(r.api.version, '1.2.4');
    assert.equal(r.api.preferences().stayOnLegacy, true);
    assert.equal(typeof r.api.refreshOrders, 'function');
    assert.equal(typeof r.api.refreshStock, 'function');
    r.click('launch');
    r.click('menu-settings');
    assert.equal(r.toolDialog.open, true);
    assert.equal(r.requests.length, 0);
  }
});

test('migration and canonical copies do not install duplicate hooks or override existing preferences in either load order', () => {
  for (const [first, second] of [[source, legacySource], [legacySource, source]]) {
    const r = runtime({ scriptSource: first });
    r.api.setPreference(KEYS.legacy, false);
    const api = r.api;
    const fetch = r.context.fetch;
    const open = r.context.XMLHttpRequest.prototype.open;
    vm.runInContext(second, r.context);
    assert.equal(r.context.P9TCGPowerTools, api);
    assert.equal(r.context.fetch, fetch);
    assert.equal(r.context.XMLHttpRequest.prototype.open, open);
    assert.equal(r.navigate('https://new.tcgpowertools.com/login-redirect').prevented, false);
  }
});
