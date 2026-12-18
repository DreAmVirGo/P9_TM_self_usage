// ==UserScript==
// @name         P9 Manabase
// @namespace    local.p9.manabase
// @version      1.3.0
// @description  Multi-strategy pricing for Listing Studio and Stock, Pickstream, packing, shipping, collection notes, tracking and CSV export.
// @homepageURL  https://github.com/DreAmVirGo/P9_TM_self_usage/tree/main/p9-manabase
// @match        https://manabase.co.uk/*
// @match        https://www.cardmarket.com/en/*/Products*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_removeValueChangeListener
// @grant        GM_deleteValue
// @grant        GM_openInTab
// @grant        GM_xmlhttpRequest
// @connect      downloads.s3.cardmarket.com
// @connect      www.ecb.europa.eu
// @sandbox      raw
// @noframes
// @updateURL    https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-manabase/p9-manabase.user.js
// @downloadURL  https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-manabase/p9-manabase.user.js
// ==/UserScript==

(() => {
  'use strict';

  const VERSION = '1.3.0';
  const ORIGIN = 'https://manabase.co.uk';
  const PDF_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@5.6.205/build/';
  const FEATURE_SETTINGS = [
    { id: 'show-pricing', key: 'p9.manabase.showPricing', label: 'Show P9 Pricing in Listing Studio and Stock' },
    { id: 'show-tracking', key: 'p9.manabase.showTrackingImport', label: 'Show Royal Mail tracking import' },
    { id: 'show-export', key: 'p9.manabase.showPickGroupExport', label: 'Show Export CSV button on Pick Groups' },
    { id: 'show-box-codes', key: 'p9.manabase.showPickstreamBoxCodes', label: 'Show box codes in Pickstream' },
    { id: 'show-pick-quantity', key: 'p9.manabase.showPickQuantity', label: 'Show quantity dots on Pick buttons' },
    { id: 'show-packing-actions', key: 'p9.manabase.showPackingActions', label: 'Show Pack and Unpack controls' },
    { id: 'show-shipping-actions', key: 'p9.manabase.showShippingActions', label: 'Show Ship controls' },
    { id: 'show-order-selection', key: 'p9.manabase.showOrderSelection', label: 'Show order selection checkboxes' },
    { id: 'show-packing-issues', key: 'p9.manabase.showPackingIssues', label: 'Show order issue badges' },
    { id: 'show-packing-filters', key: 'p9.manabase.showPackingFilters', label: 'Show Packed and Unpacked filters on Orders' },
    { id: 'show-collection', key: 'p9.manabase.showCollection', label: 'Show Collection button on order details' },
    { id: 'draggable-launcher', key: 'p9.manabase.draggableLauncher', label: 'Allow dragging the P9 Manabase button' },
  ];
  const LAUNCHER_POSITION_KEY = 'p9.manabase.launcherPosition';
  const PACKED_KEY_PREFIX = 'p9.manabase.packedOrder.';
  const PACKING_FILTER_PARAM = 'p9_packing';
  const COLLECTION_NOTE = 'Collection';
  const PACKING_ICONS = {
    pack: 'https://img.icons8.com/pastel-glyph/64/packing.png',
    unpack: 'https://img.icons8.com/pastel-glyph/64/unpacking.png',
    ship: 'https://img.icons8.com/ios/50/shipped.png',
  };
  const CSV_COLUMNS = [
    'idOrder', 'dateBought', 'shippingMethod', 'temporaryEmail',
    'shippingAddressName', 'shippingAddressExtra', 'shippingAddressStreet',
    'shippingAddressCity', 'shippingAddressZip', 'shippingAddressCountry', 'phone',
    'articleCategories', 'articles', 'articleValue', 'totalValue', 'currencyCode',
    'note', 'PID', 'issues',
  ];
  const cardmarketDateFormat = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZoneName: 'longOffset',
  });
  const text = (node) => node?.textContent.trim().replace(/\s+/g, ' ') ?? '';
  const normalizeTracking = (value) => String(value ?? '').replace(/\s+/g, '').toUpperCase();
  const trackingFormat = /^[A-Z]{2}\d{9}[A-Z]{2}$/;

  function parseBoxCode(comment) {
    return /(?:^|\s)\.([A-Z][A-Z0-9]*(?:[.-][A-Z0-9]+)*)\.\s*$/i
      .exec(comment ?? '')?.[1].toUpperCase() ?? '';
  }

  function parseLabelText(source, page) {
    // Match the original combined reference and the separate reference/SKU layout
    // from P9 TCGPowerTools. Manabase matches by Cardmarket ID, so SKU is optional.
    const upper = source.toUpperCase();
    const compact = upper
      .replace(/\b\d+\s*[X×](?=\s*[\p{L}\p{N}_-]+(?:\s+[\p{L}\p{N}_-]+)*\s*\(\s*\d)/gu, 'SKU:')
      .replace(/\s+/g, '');
    const refs = [...compact.matchAll(/CUSTOMERREF:/g)];
    const order = compact.match(/CUSTOMERREF:(?:\d+\/)?(?:[A-Z]+\d+\(\d+\))?(\d{8,15})(?![\d/])/);
    const tracking = [...upper.matchAll(/\b[A-Z]\s*[A-Z]\s*(?:\d\s*){9}[A-Z]\s*[A-Z]\b/g)];
    const label = {
      page, orderId: order?.[1] ?? '', tracking: tracking.length === 1 ? normalizeTracking(tracking[0][0]) : '',
      error: '',
    };
    if (!source.trim()) label.error = 'No readable text layer. Scanned PDFs require OCR.';
    else if (refs.length > 1 || tracking.length > 1) label.error = 'Multiple labels or tracking numbers on this page.';
    else if (!order) label.error = 'No supported Cardmarket order number in Customer Ref.';
    return label;
  }

  async function extractPdf(data, pdfjs, onProgress) {
    const task = pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: true });
    try {
      const pdf = await task.promise;
      const labels = [];
      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
        const page = await pdf.getPage(pageNo);
        const { items } = await page.getTextContent();
        labels.push(parseLabelText(items.map((item) => item.str ?? '').join('\n'), pageNo));
        page.cleanup();
        onProgress?.(pageNo, pdf.numPages);
      }
      return labels;
    } finally {
      await task.destroy();
    }
  }

  function planLabels(labels) {
    const orders = new Map();
    const trackingOwners = new Map();
    for (const label of labels) {
      if (label.error) continue;
      if (!orders.has(label.orderId)) orders.set(label.orderId, new Set());
      orders.get(label.orderId).add(label.tracking);
      if (!label.tracking) continue;
      if (!trackingOwners.has(label.tracking)) trackingOwners.set(label.tracking, new Set());
      trackingOwners.get(label.tracking).add(label.orderId);
    }
    const seen = new Set();
    return labels.map((label) => {
      let blocked = label.error;
      if (!blocked && orders.get(label.orderId).size > 1) blocked = 'Conflicting labels for this order.';
      if (!blocked && !label.tracking) blocked = 'No tracking number; skipped.';
      if (!blocked && trackingOwners.get(label.tracking).size > 1) blocked = 'Tracking is shared by multiple orders.';
      if (!blocked && seen.has(label.orderId)) blocked = 'Duplicate label; skipped.';
      if (!blocked) seen.add(label.orderId);
      return { ...label, blocked, current: null };
    });
  }

  function groupId(pathname) {
    return pathname.match(/^\/pickstream\/manager\/(\d+)\/?$/)?.[1];
  }

  function packingGroupId(pathname) {
    return pathname.match(/^\/orders\/packing\/(\d+)\/?$/)?.[1];
  }

  function pickstreamLink(doc, id) {
    return [...doc.querySelectorAll('main a[href]')].find((link) => {
      const url = new URL(link.getAttribute('href'), ORIGIN);
      return url.origin === ORIGIN && url.pathname === '/pickstream' && url.searchParams.get('group') === id;
    });
  }

  function readPickGroup(doc, id) {
    const name = text(doc.querySelector('main h2.text-2xl'));
    if (!name) throw new Error('The Pick Group name could not be read.');
    const heading = [...doc.querySelectorAll('main h2, main h3')].find((node) => text(node) === 'Orders');
    const entries = heading?.parentElement.nextElementSibling?.children;
    if (!entries?.length) throw new Error('This Pick Group has no exportable orders.');
    const orders = Array.from(entries, (entry, index) => {
      const links = [...entry.querySelectorAll('a[href]')].map((link) => new URL(link.getAttribute('href'), ORIGIN));
      const link = links.find((url) => ['cardmarket.com', 'www.cardmarket.com'].includes(url.hostname)
        && /^\/[a-z]{2}\/[^/]+\/Orders\/\d+\/?$/i.test(url.pathname));
      if (!link) throw new Error(`Order ${index + 1} does not have a Cardmarket order link.`);
      const [, , game, , orderId] = link.pathname.split('/');
      return { orderId, game, pid: `${name}${String(index + 1).padStart(2, '0')}` };
    });
    if (new Set(orders.map((order) => order.orderId)).size !== orders.length) {
      throw new Error('The Pick Group contains duplicate Cardmarket order numbers.');
    }
    return { id, name, orders };
  }

  function pickingIssues(order) {
    const articles = new Map(order.articles.map((article) => [String(article.id), article]));
    const recorded = new Set();
    const issues = order.picking_notes.map((note) => {
      const article = String(note.article_id);
      recorded.add(`${article}:${note.kind}`);
      const card = note.card || articles.get(article)?.name || 'Card';
      const details = note.text?.trim();
      const issue = note.kind === 'missing'
        ? ['Missing', details].filter(Boolean).join(' · ')
        : details || 'Picking issue';
      return `${card} — ${issue}`;
    });
    for (const article of articles.values()) {
      if (!article.pick_issue || recorded.has(`${article.id}:${article.pick_issue}`)) continue;
      issues.push(`${article.name || 'Card'} — ${article.pick_issue === 'missing' ? 'Missing' : 'Picking issue'}`);
    }
    return issues;
  }

  function verifyPickGroup(data, id) {
    if (String(data?.id) !== id || !Array.isArray(data.orders)) throw new Error('Manabase did not return the expected Pick Group.');
    return data;
  }

  async function fetchPickGroup(id, request) {
    if (!/^\d+$/.test(id)) throw new Error('Invalid Pick Group number.');
    const response = await request(`/pickstream/groups/${id}`, {
      headers: { Accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin',
      redirect: 'error', signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`Could not read Pick Group orders (HTTP ${response.status}).`);
    return verifyPickGroup(await response.json(), id);
  }

  async function readGroupOrders(id, request = fetch) {
    const data = await fetchPickGroup(id, request);
    const orders = new Map();
    for (const order of data.orders) {
      const orderId = String(order.cm_order_id);
      if (!/^\d{8,15}$/.test(orderId) || orders.has(orderId)
        || !Array.isArray(order.articles) || !Array.isArray(order.picking_notes)) {
        throw new Error('Could not verify the Pick Group order or picking issue data.');
      }
      orders.set(orderId, { issues: pickingIssues(order), paid: order.status === 'paid' && !order.withdrawn });
    }
    return orders;
  }

  function collectionState(group, orderId) {
    const matching = group.orders.filter((entry) => String(entry.cm_order_id) === orderId);
    if (matching.length !== 1) throw new Error('Could not identify this order in its Pick Group. Refresh the order and try again.');
    const [order] = matching;
    if (!Array.isArray(order.articles) || !order.articles.length || !Array.isArray(order.picking_notes)) {
      throw new Error('Manabase did not return the card lines and picking notes for this order.');
    }
    const articles = order.articles.map((article) => String(article?.id));
    if (new Set(articles).size !== articles.length || articles.some((id) => !/^[1-9]\d*$/.test(id))) {
      throw new Error('Manabase did not return valid card lines for this order.');
    }
    const noted = new Set(order.picking_notes
      .filter((note) => note?.kind === 'note' && typeof note.text === 'string'
        && note.text.trim().toLowerCase() === COLLECTION_NOTE.toLowerCase())
      .map((note) => String(note.article_id)));
    return { articles, noted, canAddNotes: order.can_report_issue && !order.withdrawn };
  }

  async function addCollectionNotes(groupId, orderId, { group, csrf }, request = fetch) {
    const before = collectionState(verifyPickGroup(group, groupId), orderId);
    const pending = before.articles.filter((id) => !before.noted.has(id));
    if (!pending.length) return { added: 0, existing: before.articles.length, remaining: 0 };
    if (!before.canAddNotes) throw new Error('Manabase does not allow picking notes on this order.');
    if (!csrf) throw new Error('Manabase did not provide a Pickstream note form.');

    for (const id of pending) {
      // Reuse the same native idempotency key for this card line on retries.
      const input = new TextEncoder().encode(`P9 Manabase Collection ${orderId} ${id}`);
      const digest = await crypto.subtle.digest('SHA-256', input);
      const key = Array.from(new Uint8Array(digest, 0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');
      try {
        const response = await request(`/pickstream/articles/${id}/issues`, {
          method: 'POST', body: JSON.stringify({ kind: 'note', text: COLLECTION_NOTE }),
          headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': csrf, 'Idempotency-Key': key },
          credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(12000),
        });
        if ([401, 403, 429].includes(response.status)) break;
      } catch {
        // A lost response can follow a successful write. Verify what was saved before retrying.
        break;
      }
    }

    let after;
    try {
      after = collectionState(await fetchPickGroup(groupId, request), orderId);
    } catch {
      throw new Error('Manabase could not verify the Collection notes. Click Collection to check again.');
    }
    const confirmed = after.articles.filter((id) => after.noted.has(id));
    const existing = confirmed.filter((id) => before.noted.has(id)).length;
    return { added: confirmed.length - existing, existing, remaining: after.articles.length - confirmed.length };
  }

  function formatOrderDate(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const parts = Object.fromEntries(cardmarketDateFormat.formatToParts(date).map(({ type, value }) => [type, value]));
    const offset = parts.timeZoneName.replace('GMT', '').replace(':', '');
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}${offset || '+0000'}`;
  }

  function splitPostcode(line, country) {
    if (!line) return { city: '', zip: '' };
    const patterns = {
      GB: /\b(?:GIR\s?0AA|[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2})\b/i,
      NL: /^\d{4}\s?[A-Z]{2}\b/i,
      IE: /^(?:[A-Z]\d{2}|D6W)\s?[A-Z\d]{4}\b/i,
    };
    const standardPrefix = /^(?:[A-Z]{1,3}-)?\d{3,6}(?:-\d{2,4})?\b/i;
    const postcode = (patterns[country] ?? standardPrefix).exec(line);
    if (!postcode) return { city: line, zip: '' };
    const before = line.slice(0, postcode.index).trim();
    const after = line.slice(postcode.index + postcode[0].length).trim();
    if (before && after) return { city: line, zip: '' };
    return { city: (before || after).replace(/^,\s*|,\s*$/g, ''), zip: postcode[0] };
  }

  function extractAddress(root) {
    const address = root.querySelector('[data-address-panel] address');
    if (!address) return {};
    const lines = [''];
    for (const node of address.childNodes) {
      if (node.nodeName === 'BR') lines.push('');
      else lines[lines.length - 1] += node.textContent;
    }
    const [name, ...parts] = lines.map((line) => line.trim().replace(/\s+/g, ' ')).filter(Boolean);
    const country = /^[A-Z]{2}$/i.test(parts.at(-1) ?? '') ? parts.pop().toUpperCase() : '';
    const { city, zip } = splitPostcode(parts.pop(), country);
    // Manabase renders Cardmarket's optional extra address above the street.
    const street = parts.pop();
    return {
      shippingAddressName: name,
      shippingAddressStreet: street,
      shippingAddressExtra: parts.join(', '),
      shippingAddressCity: city,
      shippingAddressZip: zip,
      shippingAddressCountry: country,
    };
  }

  function readAmount(value) {
    const match = /^(£|€|US\$|[A-Z]{3})\s*([\d,]+(?:\.\d{2})?)$/.exec(value);
    if (!match) return {};
    const currency = { '£': 'GBP', '€': 'EUR', 'US$': 'USD' }[match[1]] ?? match[1];
    return { currency, amount: match[2].replace(/,/g, '') };
  }

  function orderToCsvRow(root, order) {
    const facts = new Map([...root.querySelectorAll('dl dt')].map((node) => [text(node), text(node.nextElementSibling)]));
    const overview = [...root.querySelectorAll('h2')];
    const shipping = text(overview.find((node) => text(node) === 'Shipping')?.nextElementSibling);
    // Click & Drop already maps the equivalent first-class Signed For service.
    const shippingMethod = shipping === 'UK Signed Large Letter (1st Class Signed For) (Online)'
      ? 'UK Signed Large Letter (1st Class Signed For)' : shipping;
    const dateBought = formatOrderDate([...root.querySelectorAll('ol li')]
      .find((node) => text(node.querySelector('time')?.previousElementSibling) === 'Created')
      ?.querySelector('time')?.getAttribute('datetime'));
    const articleValue = readAmount(text(overview.find((node) => /^Items \(\d+\)$/.test(text(node)))?.nextElementSibling));
    const totalValue = readAmount(facts.get('Order total') ?? '');
    const quantity = (facts.get('Items') ?? '').replace(/,/g, '');
    const articles = /^\d+$/.test(quantity) ? quantity : '';
    const address = extractAddress(root);
    const itemRows = [...root.querySelectorAll('table tbody tr')];
    const conditionColumn = [...root.querySelectorAll('table thead th')].findIndex((node) => text(node).startsWith('Condition'));
    const isMagicSingles = order.game === 'Magic' && conditionColumn >= 0 && itemRows.length > 0
      && itemRows.every((row) => row.cells[conditionColumn]?.getAttribute('data-sort-value'));
    const validation = [];
    if (!address.shippingAddressName) validation.push('Shipping address unavailable');
    else if (!address.shippingAddressStreet || !address.shippingAddressCity
      || !address.shippingAddressZip || !address.shippingAddressCountry) validation.push('Check shipping address');
    if (!shippingMethod) validation.push('Shipping method unavailable');
    if (!dateBought) validation.push('Order date unavailable');
    if (!articles || Number(articles) === 0) validation.push('Item quantity unavailable');
    return {
      idOrder: order.orderId, temporaryEmail: `shipment-${order.orderId}@cardmarket.com`,
      PID: order.pid, ...address, shippingMethod, dateBought, articles,
      articleValue: articleValue.amount, totalValue: totalValue.amount, currencyCode: totalValue.currency,
      articleCategories: isMagicSingles ? 'Magic Single' : '', issues: (order.issues ?? []).join('\n'), validation,
    };
  }

  function serializeCsv(rows, columns = CSV_COLUMNS) {
    const escape = (value) => {
      const field = String(value ?? '');
      return /[",\r\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field;
    };
    const records = rows.map((row) => columns.map((column) => escape(row[column])).join(','));
    return `\uFEFF${[columns.map(escape).join(','), ...records].join('\r\n')}`;
  }

  function findTrackingForm(root, orderId) {
    if (!/^\d{8,15}$/.test(orderId)) return null;
    const path = `/orders/${orderId}/tracking`;
    const button = [...root.querySelectorAll('form[data-ship-form] button[formaction]')]
      .find((node) => new URL(node.getAttribute('formaction'), ORIGIN).href === ORIGIN + path);
    const form = button?.form;
    const input = form?.querySelector('input[name="tracking_number"]');
    if (form?.method !== 'post' || !input || input.disabled || button.disabled
      || !form.querySelector('input[name="csrf_token"]')?.value) return null;
    return { form, input, path, current: normalizeTracking(input.value) };
  }

  async function saveTracking(target, tracking, request = fetch) {
    if (!trackingFormat.test(tracking)) throw new Error('The tracking number is invalid.');
    const body = new FormData(target.form);
    body.set('tracking_number', tracking);
    const response = await request(target.path, {
      method: 'POST', body, headers: { Accept: 'application/json' }, credentials: 'same-origin',
      redirect: 'error', signal: AbortSignal.timeout(20000),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || normalizeTracking(result?.tracking) !== tracking) {
      throw new Error(result?.error || 'Manabase did not confirm this tracking number.');
    }
  }

  function orderState(root) {
    return text(root.querySelector('[data-order-state]')).toLowerCase();
  }

  function isShipped(state) {
    return ['sent', 'shipped', 'received', 'arrived'].includes(state);
  }

  function findShipmentForm(root, orderId) {
    if (!/^\d{8,15}$/.test(orderId)) return null;
    const path = `/orders/${orderId}/ship`;
    const form = [...root.querySelectorAll('form[data-ship-form][action]')]
      .find((candidate) => new URL(candidate.getAttribute('action'), ORIGIN).href === ORIGIN + path);
    const submit = form?.querySelector('button:not([formaction])');
    if (form?.method !== 'post' || submit?.type !== 'submit' || submit.disabled || form.dataset.sending === 'yes'
      || !form.querySelector('input[name="csrf_token"]')?.value) return null;
    return { form, path };
  }

  async function shipOrder(orderId, read, request = fetch) {
    const current = await read(orderId);
    const state = orderState(current);
    if (isShipped(state)) return { state, changed: false };
    if (state !== 'paid') return { reason: 'The order is no longer paid.' };
    const target = findShipmentForm(current, orderId);
    if (!target) return { reason: 'The native Ship action is unavailable.' };
    const tracking = target.form.querySelector('input[name="tracking_number"]');
    if (tracking?.required && !tracking.value.trim()) return { reason: 'The order requires a tracking number.' };

    let requestError;
    try {
      const response = await request(target.path, {
        method: 'POST', body: new FormData(target.form), headers: { Accept: 'application/json' },
        credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        requestError = payload?.error || `Manabase returned HTTP ${response.status}.`;
      }
    } catch (error) {
      requestError = error.message;
    }
    // A lost response can follow a successful Cardmarket write. Read back once.
    try {
      const confirmed = orderState(await read(orderId));
      if (isShipped(confirmed)) return { state: confirmed, changed: true };
    } catch (error) {
      requestError ||= error.message;
    }
    throw new Error(`Shipment for #${orderId} could not be verified.${requestError ? ` ${requestError}` : ''}`);
  }

  // Pricing is independent of native autoprice. All calculations use minor currency units.
  const CONDITIONS = ['MT', 'NM', 'EX', 'GD', 'LP', 'PL', 'PO'];
  const GUIDE_LABELS = {
    trend: 'Trend', low: 'Lowest', avg: 'Average', avg1: 'AVG 1', avg7: 'AVG 7', avg30: 'AVG 30',
  };
  const PRICE_MODES = {
    max: 'MAX · 最高', min: 'MIN · 最低', percentile: '百分位', median: '中位数', mean: '平均价',
    first: '按顺序取首个有效价',
  };
  const OFFER_MODES = {
    percentile: '百分位 · 向上取整', ptPercentile: '百分位 · PowerTools', rank: '第 N 低价', cheapestMean: '最低前 N% 的均价',
  };
  const SELLER_TYPES = {
    professional: 'Professional + Powerseller', all: '全部卖家', private: 'Private', powerseller: '仅 Powerseller',
  };
  const REPUTATIONS = ['不限（含未评级）', 'Outstanding', 'Very good 或以上', 'Good 或以上', 'Average 或以上', '任何已评级卖家'];
  const MARKET_LIMIT = 15;

  const CM_ORIGIN = 'https://www.cardmarket.com';
  const CM_GAMES = {
    1: 'Magic', 3: 'YuGiOh', 6: 'Pokemon', 8: 'Vanguard', 9: 'FinalFantasy', 10: 'WeissSchwarz',
    13: 'DragonBallSuper', 16: 'FleshAndBlood', 17: 'Digimon', 18: 'OnePiece', 19: 'Lorcana',
    20: 'BattleSpiritsSaga', 21: 'StarWarsUnlimited', 22: 'Riftbound', 23: 'Cyberpunk', 24: 'Gundam', 25: 'Sorcery',
  };
  const CM_COUNTRIES = {
    AT: [1, 'Austria'], BE: [2, 'Belgium'], BG: [3, 'Bulgaria'], CH: [4, 'Switzerland'], CY: [5, 'Cyprus'],
    CZ: [6, 'Czech Republic'], DE: [7, 'Germany'], DK: [8, 'Denmark'], EE: [9, 'Estonia'], ES: [10, 'Spain'],
    FI: [11, 'Finland'], FR: [12, 'France'], GB: [13, 'United Kingdom'], GR: [14, 'Greece'], HU: [15, 'Hungary'],
    IE: [16, 'Ireland'], IT: [17, 'Italy'], LI: [18, 'Liechtenstein'], LT: [19, 'Lithuania'], LU: [20, 'Luxembourg'],
    LV: [21, 'Latvia'], MT: [22, 'Malta'], NL: [23, 'Netherlands'], NO: [24, 'Norway'], PL: [25, 'Poland'],
    PT: [26, 'Portugal'], RO: [27, 'Romania'], SE: [28, 'Sweden'], SG: [29, 'Singapore'], SI: [30, 'Slovenia'],
    SK: [31, 'Slovakia'], CA: [33, 'Canada'], HR: [35, 'Croatia'], JP: [36, 'Japan'], IS: [37, 'Iceland'],
  };
  const CM_LOCATION = new Map(Object.entries(CM_COUNTRIES).map(([code, [, label]]) => [label, code]));
  const CM_TYPES = { all: '', professional: '1,2', professionalOnly: '1', powerseller: '2', private: '0' };
  const CM_RATINGS = { outstanding: 1, 'very-good': 2, good: 3, average: 4, bad: 5, poor: 5, none: 0 };
  const CM_PAGE_LIMIT = 300;
  const CM_EXTRA_PAGES = 8;

  function cmCountries(q) {
    return q.country === 'ALL' ? q.countryGroup ?? [] : [q.country];
  }

  function cmCountryIds(q) {
    return cmCountries(q).map(code => String(CM_COUNTRIES[code][0])).sort();
  }

  function cardmarketUrl(q, session) {
    if (!Object.hasOwn(CM_GAMES, q.game) || !Number.isSafeInteger(q.product_id) || q.product_id < 1 ||
        !Number.isInteger(q.language_id) || q.language_id < 1 || typeof q.foil !== 'boolean' ||
        !CONDITIONS.includes(q.condition) || !Object.hasOwn(CM_TYPES, q.type) ||
        !Number.isInteger(q.reputation) || q.reputation < 1 || q.reputation > 5 ||
        (q.countryGroup != null && (q.country !== 'ALL' || !Array.isArray(q.countryGroup) || !q.countryGroup.length ||
          new Set(q.countryGroup).size !== q.countryGroup.length)) ||
        !cmCountries(q).every(code => Object.hasOwn(CM_COUNTRIES, code))) throw new Error('暂不支持此游戏或 Cardmarket 筛选条件。');
    const url = new URL(`/en/${CM_GAMES[q.game]}/Products`, CM_ORIGIN);
    url.search = new URLSearchParams({
      idProduct: q.product_id, language: q.language_id, sellerCountry: cmCountryIds(q).join(','),
      minCondition: CONDITIONS.indexOf(q.condition) + 1, isFoil: q.foil ? 'Y' : 'N',
      sellerType: CM_TYPES[q.type], sellerReputation: q.reputation, maxShippingTime: 7, amount: 0,
    }).toString();
    url.hash = `p9-quotes-${session}`;
    return url.href;
  }

  function cmAmount(raw, currency) {
    let s = String(raw ?? '').trim().replace(/[\s\u00a0\u202f]/g, '');
    const symbol = currency === 'GBP' ? '£' : currency === 'EUR' ? '€' : '';
    if (!symbol || !s.includes(symbol)) return null;
    s = s.replace(symbol, '');
    if (!/^(?:\d+|\d{1,3}(?:[.,]\d{3})+)[.,]\d{2}$/.test(s)) return null;
    const amount = minorUnits(`${s.slice(0, -3).replace(/[.,]/g, '')}.${s.slice(-2)}`);
    return amount > 0 ? (amount / 100).toFixed(2) : null;
  }

  function cmCount(s) {
    const value = String(s ?? '').trim();
    return /^(?:\d+|\d{1,3}(?:[.,\s]\d{3})+)$/.test(value) ? Number(value.replace(/\D/g, '')) : null;
  }

  function cmFieldsMatch(filters, q) {
    const exact = (values, target) => [...values].sort().join(',') === target;
    return filters.id === String(q.product_id) && exact(filters.language, String(q.language_id)) &&
      exact(filters.country, cmCountryIds(q).join(',')) &&
      (exact(filters.types, CM_TYPES[q.type]) || (q.type === 'all' && exact(filters.types, '0,1,2'))) &&
      filters.condition === String(CONDITIONS.indexOf(q.condition) + 1) &&
      filters.reputation === String(q.reputation) && filters.shipping === '7' && !filters.other &&
      (filters.foil === (q.foil ? 'Y' : 'N') || (!q.foil && filters.foil == null));
  }

  function cmFilterState(doc) {
    const form = doc.querySelector('#FilterForm');
    if (!form) throw new Error('Cardmarket 商品筛选栏不可用。请检查登录、验证提示和站点访问权限。');
    const options = group => [...form.elements].filter(e => e.name.startsWith(`${group}[`));
    const selected = group => options(group).filter(e => e.checked).map(e => e.value);
    const field = name => form.elements.namedItem(name)?.value;
    const other = Number(field('amount') ?? 0) !== 0 || [...form.elements].some(el =>
      el.name.startsWith('extra[') && el.name !== 'extra[isFoil]' &&
      (el.type === 'checkbox' ? el.checked : !['0', ''].includes(el.value)));
    const languages = options('language');
    return {
      id: field('idProduct'), language: selected('language'), country: selected('sellerCountry'),
      languageOptions: languages.map(e => e.value), languageLabel: text(languages.find(e => e.checked)?.labels?.[0]),
      countryOptions: options('sellerCountry').map(e => e.value), typeOptions: options('sellerType').map(e => e.value),
      types: selected('sellerType'), condition: field('minCondition'), reputation: field('sellerReputation'),
      foil: field('extra[isFoil]'), shipping: field('maxShippingTime'), other,
    };
  }

  function cmTooltip(el) {
    return (el?.getAttribute('data-bs-original-title') || el?.getAttribute('title') || el?.getAttribute('aria-label') || '')
      .replace(/&nbsp;|\u00a0/g, ' ').trim();
  }

  function cmInScope(offer, query) {
    const countries = cmCountries(query);
    const types = CM_TYPES[query.type];
    return (!countries.length || countries.includes(offer.country)) &&
      (!types || types.split(',').includes(String(offer.commercial))) &&
      offer.language_id === query.language_id && offer.foil === query.foil &&
      CONDITIONS.includes(offer.condition) && CONDITIONS.indexOf(offer.condition) <= CONDITIONS.indexOf(query.condition);
  }

  function cmOffer(row, query, languageLabel) {
    const seller = text(row.querySelector('.seller-name a[href*="/Users/"]'));
    const id = /^articleRow(\d+)$/.exec(row.id)?.[1];
    const country = CM_LOCATION.get(cmTooltip(row.querySelector('.seller-name .icon')).replace(/^Item location:\s*/, ''));
    const type = row.querySelector('.col-seller [class*="fonticon-users-"]')?.className || '';
    const commercial = type.includes('users-powerseller') ? 2 : type.includes('users-professional') ? 1 :
      !type || type.includes('users-private') ? 0 : null;
    const grade = row.querySelector('.col-seller [class*="fonticon-seller-rating-"]')?.className || '';
    const rating = CM_RATINGS[/fonticon-seller-rating-([\w-]+)/.exec(grade)?.[1]];
    const sales = cmCount(/^([\d,.\s]+)\s+Sales?\b/i.exec(cmTooltip(row.querySelector('.sell-count')))?.[1]);
    const condition = text(row.querySelector('.article-condition')).toUpperCase();
    const quantity = cmCount(text(row.querySelector('.col-offer .item-count')));
    const price = cmAmount(text(row.querySelector('.col-offer .price-container .color-primary.fw-bold')), query.currency);
    const attrs = [...row.querySelectorAll('.product-attributes .icon')].map(cmTooltip);
    const foil = attrs.some(a => /^(?:Foil|Holo)$/i.test(a));
    const signed = attrs.some(a => /signed|signature/i.test(a));
    const altered = attrs.some(a => /altered|artwork/i.test(a));
    const playset = attrs.some(a => /playset/i.test(a));
    const unexpectedFinish = attrs.some(a => /reverse|rainbow foil|cold foil/i.test(a));
    const language = label => label?.toLowerCase().replace('simplified chinese', 's-chinese').replace('traditional chinese', 't-chinese');
    if (!languageLabel || !attrs.some(a => language(a) === language(languageLabel)) ||
        !seller || !id || !country || !Number.isInteger(commercial) || !Number.isInteger(rating) ||
        !Number.isSafeInteger(sales) || !(quantity > 0) || !price || unexpectedFinish) return null;
    const offer = { id, seller, country, commercial, rating, sales, condition, quantity, price,
      foil, signed, altered, playset, language_id: query.language_id };
    return cmInScope(offer, query) ? offer : null;
  }

  function cmQuote(offers, count, capped = false) {
    if (capped || count >= CM_PAGE_LIMIT) {
      return { error: 'Cardmarket 已到 300 条显示上限，请缩小卖家范围或使用完整快照。',
        limited: true, capped: true, minimumCount: Math.max(CM_PAGE_LIMIT, count) };
    }
    if (offers.length !== count || offers.some(row => !row) || new Set(offers.map(o => o.id)).size !== count) {
      return { error: 'Cardmarket 有无法核实或重复的挂单，跳过该卡。', limited: true };
    }
    return { offers, limited: false, direct: true, captured: Date.now() };
  }

  async function collectCMPage(query, ready, progress) {
    const visible = e => !!e?.getClientRects().length && !e.hidden;
    const rows = () => [...document.querySelectorAll('#table .article-row')];
    const more = () => document.getElementById('loadMoreButton');
    const capped = () => visible(document.getElementById('MaxResultsReachedNotice'));
    const verify = () => {
      ready();
      if (!location.pathname.startsWith(`/en/${CM_GAMES[query.game]}/Products/`) ||
          !cmFieldsMatch(cmFilterState(document), query)) {
        throw new Error('Cardmarket 返回的卡牌或筛选范围不符，已停止。请检查个人筛选和所选卡面。');
      }
      if (visible(document.querySelector('#loadMore .alert-danger, #table .alert-danger'))) {
        throw new Error('Cardmarket 未能完整加载挂单，已停止。');
      }
    };
    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    const initial = Date.now();
    while (!document.querySelector('#FilterForm') && Date.now() - initial < 5000) {
      ready();
      await pause(250);
    }
    ready();
    const fields = cmFilterState(document);
    if (fields.id === String(query.product_id) && location.pathname.startsWith(`/en/${CM_GAMES[query.game]}/Products/`)) {
      // Cardmarket can drop an unsupported language from the URL and then display other languages.
      if (fields.languageOptions.length && !fields.languageOptions.includes(String(query.language_id))) {
        return { error: '此商品不提供所选语言，已跳过该项。' };
      }
      if (query.foil && fields.foil == null) return { error: '此商品无法单独筛选闪卡，已跳过该项。' };
    }
    verify();
    if (!fields.languageLabel) throw new Error('Cardmarket 页面缺少所选语言名称，无法核对挂单。');
    if (!document.getElementById('table')) throw new Error('Cardmarket 未显示报价表，请核对商品页。');
    let previous = [];
    for (;;) {
      verify();
      const current = rows();
      const count = current.length;
      progress(count);
      if (capped() || count >= CM_PAGE_LIMIT) {
        const seenIds = current.map(row => /^articleRow(\d+)$/.exec(row.id)?.[1]);
        if (seenIds.some(id => !id) || new Set(seenIds).size !== count) {
          return { error: '达到上限前已出现重复或不明挂单，已跳过该项。', limited: true };
        }
        return { ...cmQuote([], count, true), seenIds, countryOptions: fields.countryOptions, typeOptions: fields.typeOptions };
      }
      if (previous.some((id, index) => current[index]?.id !== id)) return cmQuote([], Math.max(1, count));
      const button = more();
      if (!visible(button)) {
        if (previous.length && count <= previous.length) throw new Error('翻页没有增加有效行，无法确认报价完整。');
        if (!count && !/no (?:matching |available )?(?:articles|offers|results|items)/i.test(text(document.getElementById('table')))) {
          return { error: 'Cardmarket 未显示可验证的挂单。' };
        }
        return cmQuote(current.map(row => cmOffer(row, query, fields.languageLabel)), count);
      }
      if (!count || button.disabled || button.form?.dataset.ajaxAction !== 'Product_LoadMoreArticles') {
        throw new Error('Cardmarket 翻页按钮不可用，已停止。');
      }
      previous = current.map(row => row.id);
      // Only the normal, visible Show more control on the requested product page.
      await pause(2200);
      verify();
      if (!visible(button) || button.disabled || rows().length !== count) {
        throw new Error('报价页已在其他操作中变动，请重新预览。');
      }
      button.click();
      const started = Date.now();
      while (!capped() && (rows().length <= count || (visible(more()) && more().disabled))) {
        ready();
        if (Date.now() - started > 20000) throw new Error('Cardmarket 翻页超时，请检查网站提示后再继续。');
        await pause(300);
      }
      await pause(450);
    }
  }

  // A partial page is never an input to a price. If the form exposes all the relevant
  // choices, try non-overlapping groups and require every group to be complete.
  function cmSubqueries(query, quote) {
    const all = Object.keys(CM_COUNTRIES);
    const options = new Set(quote.countryOptions);
    const requested = cmCountries(query);
    if (query.country === 'ALL' && options.size === all.length &&
        all.every(code => options.has(String(CM_COUNTRIES[code][0]))) && requested.length !== 1) {
      const order = [...new Set(['DE', 'IT', 'FR', 'ES', 'GB', 'NL', 'PL', 'AT', ...all])];
      const countries = requested.length ? requested : order;
      return [0, 1].map(parity => ({ ...query, countryGroup: countries.filter((_, i) => i % 2 === parity) }));
    }
    if ([...(quote.typeOptions ?? [])].sort().join(',') !== '0,1,2') return [];
    const types = query.type === 'all' ? ['private', 'professional']
      : query.type === 'professional' ? ['professionalOnly', 'powerseller'] : [];
    return types.map(type => ({ ...query, type }));
  }

  async function cmCompleteQuote(query, read, split, extend = () => {}) {
    let remaining = split ? CM_EXTRA_PAGES : 0;
    async function visit(scope) {
      const page = await read(scope);
      if (!page.capped || remaining < 2) return page;
      const parts = cmSubqueries(scope, page);
      if (!parts.length) return page;
      remaining -= parts.length;
      extend(parts.length);
      const offers = [], ids = new Set();
      let captured = Date.now(), segments = 0;
      for (const part of parts) {
        const child = await visit(part);
        if (child.error || child.limited) return { error: child.error || '分组行情不完整。', limited: true };
        for (const offer of child.offers) {
          if (!offer.id || ids.has(String(offer.id)) || !cmInScope(offer, part)) {
            return { error: '分组中出现重复挂单或筛选范围不符，已跳过该项。', limited: true };
          }
          ids.add(String(offer.id));
          offers.push(offer);
        }
        captured = Math.min(captured, child.captured);
        segments += child.segments ?? 1;
      }
      if (offers.length < page.minimumCount || page.seenIds?.some(id => !ids.has(String(id)))) {
        return { error: '分组读取期间有挂单消失，无法确认报价完整，请重新预览该卡。', limited: true };
      }
      return { offers, direct: true, limited: false, segments, captured };
    }
    return visit(query);
  }

  // The two origins communicate via short-lived userscript storage. Only public
  // product filters go in a request. Seller lists and ManaBase row IDs stay local.
  const CM_JOB = 'p9.manabase.quotes.';
  const CM_WAIT = 150000;

  function observeCMValue(key) {
    let received = false, value, listener;
    if (typeof GM_addValueChangeListener === 'function' && typeof GM_removeValueChangeListener === 'function') {
      listener = GM_addValueChangeListener(key, (_key, _before, after) => { value = after; received = true; });
    }
    return {
      read: () => received ? value : GM_getValue(key, null),
      close() { if (listener != null) GM_removeValueChangeListener(listener); },
    };
  }

  function cardmarketSession(requests, config, signal, status) {
    if (!normalName(config.ownSeller)) throw new Error('请先在「竞争对手」中填入本店 Cardmarket 用户名，用于排除自己的挂单。');
    if (typeof GM_openInTab !== 'function' || typeof GM_deleteValue !== 'function' ||
        typeof GM_getValue !== 'function' || typeof GM_setValue !== 'function') {
      throw new Error('Cardmarket 分页需要用 Tampermonkey 安装完整脚本并授予两个网站的访问权限。');
    }
    const session = crypto.randomUUID();
    const key = CM_JOB + session;
    const results = new Map();
    for (const request of requests.values()) cardmarketUrl(request, session);
    const limit = config.splitMarkets ? `达到 300 条时按国家或卖家类型拆分，每组最多追加 ${CM_EXTRA_PAGES} 次查询。` :
      '达到 300 条的组将被跳过。';
    if (!window.confirm(`将打开一个 Cardmarket 商品页标签，依次读取 ${requests.size} 组报价。${limit}\n只读取页面，不改价、不保存站点筛选。请勿在读取时手动翻页。继续？`)) {
      throw new DOMException('取消读取', 'AbortError');
    }
    const result = observeCMValue(key + '.result');
    let tab, serial = 0, lastTime = 0, total = requests.size, closed = false;
    async function readPage(query) {
      if (lastTime) await waitForMarket(Math.max(0, 3000 - (Date.now() - lastTime)), signal);
      signal.throwIfAborted();
      const job = { index: ++serial, total, query, at: Date.now() };
      const scope = query.countryGroup ? `${query.countryGroup.length} 个国家` : query.country;
      status(`读取 Cardmarket · ${serial} / ${total} · ${scope} · #${query.product_id}`);
      GM_setValue(key, job);
      if (!tab) tab = GM_openInTab(cardmarketUrl(query, session), { active: true, insert: true, setParent: true });
      for (;;) {
        signal.throwIfAborted();
        const message = result.read();
        if (message?.index === serial) {
          GM_deleteValue(key + '.result');
          if (message.error) throw new Error(message.error);
          const quote = message.quote;
          if (!quote || !(quote.error || quote.direct && Array.isArray(quote.offers) && quote.offers.length < CM_PAGE_LIMIT)) {
            throw new Error('未收到可验证的 Cardmarket 行情。');
          }
          lastTime = Date.now();
          return quote;
        }
        if (tab?.closed) throw new Error('Cardmarket 报价标签已关闭。可点击「继续读取」。');
        if (Date.now() - job.at > CM_WAIT) {
          throw new Error('Cardmarket 未响应。请在原网站检查验证提示、登录和脚本权限，然后点「继续读取」。');
        }
        await waitForMarket(450, signal);
      }
    }
    function close() {
      if (closed) return;
      closed = true;
      window.removeEventListener('pagehide', close);
      result.close();
      GM_deleteValue(key);
      GM_deleteValue(key + '.result');
      results.clear();
    }
    window.addEventListener('pagehide', close);
    return {
      async read(query) {
        if (closed) throw new Error('报价任务已结束。');
        if (!results.has(query.key)) {
          const quote = await cmCompleteQuote(query, readPage, config.splitMarkets, count => { total += count; });
          results.set(query.key, quote);
        }
        return results.get(query.key);
      },
      close,
    };
  }

  async function serveCardmarketPage() {
    const session = /^#p9-quotes-([a-f\d-]{36})$/.exec(location.hash)?.[1];
    if (!session || typeof GM_getValue !== 'function' || typeof GM_setValue !== 'function') return;
    const key = CM_JOB + session;
    const observer = observeCMValue(key);
    try {
      await serveCMJob(session, key, observer);
    } finally {
      observer.close();
    }
  }

  async function serveCMJob(session, key, observer) {
    const job = observer.read();
    if (!job || !Number.isInteger(job.index) || Date.now() - job.at > CM_WAIT) return;
    const original = location.href;
    const bar = document.createElement('aside');
    bar.id = 'p9-cm-status';
    bar.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:2147483647;display:flex;align-items:center;gap:14px;background:#142235;color:white;padding:14px;border-radius:8px;font:14px/1.5 system-ui;box-shadow:0 5px 25px #0003;max-width:95vw';
    const label = document.createElement('span'), stop = document.createElement('button');
    const title = `P9 Pricing · ${job.index} / ${job.total}`;
    label.textContent = `${title} · 正在核对 Cardmarket 筛选…`;
    let cancelled = false;
    stop.type = 'button';
    stop.textContent = '停止读取';
    stop.style.cssText = 'border:0;padding:6px 10px;white-space:nowrap;border-radius:5px;color:#171717;background:#ffc143';
    stop.addEventListener('click', () => { cancelled = true; stop.disabled = true; });
    bar.append(label, stop);
    document.body.append(bar);
    function ready() {
      if (cancelled) throw new Error('已从 Cardmarket 停止，剩余行可稍后继续读取。');
      if (location.href !== original || Date.now() - job.at > CM_WAIT || observer.read()?.index !== job.index) {
        throw new Error('报价任务已结束或页面已变更。');
      }
    }
    try {
      const quote = await collectCMPage(job.query, ready, count => {
        label.textContent = `${title} · 已读 ${count} 条 · 请勿切换筛选`;
      });
      ready();
      GM_setValue(key + '.result', { index: job.index, quote });
      label.textContent = quote.error ? `${title} · ${quote.error}` : `${title} · 已核对 ${quote.offers.length} 条`;
    } catch (error) {
      if (observer.read()?.index === job.index) {
        GM_setValue(key + '.result', { index: job.index, error: error.message });
      }
      label.textContent = `${title} · ${error.message}`;
      stop.remove();
      return;
    }
    // Keep one visible tab for the explicit batch. Never follow a URL supplied by a website.
    while (location.href === original && Date.now() - job.at < CM_WAIT) {
      await new Promise(resolve => setTimeout(resolve, 500));
      const next = observer.read();
      if (!next || location.href !== original) {
        bar.remove();
        if (location.href === original && !next) window.close();
        return;
      }
      if (cancelled) {
        if (next.index > job.index) GM_setValue(key + '.result', { index: next.index, error: '已从 Cardmarket 停止。' });
        if (next.index > job.index) return;
        continue;
      }
      if (next.index === job.index + 1) {
        location.replace(cardmarketUrl(next.query, session));
        return;
      }
    }
    bar.remove();
  }

  function minorUnits(value) {
    if (typeof value !== 'string' && typeof value !== 'number') return null;
    const match = /^([+-]?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value ?? '').trim());
    if (!match) return null;
    const amount = Number(match[2]) * 100 + Number((match[3] || '').padEnd(2, '0'));
    if (!Number.isSafeInteger(amount) || amount > 10000000) return null;
    return match[1] === '-' ? -amount : amount;
  }

  function normalName(value) {
    return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function sellerList(value) {
    return [...new Set(String(value).split(/[,，\n\r;；]+/).map(normalName).filter(Boolean))];
  }

  function rarityKey(value) {
    const key = normalName(value).replaceAll('_', ' ');
    return key === 'mythic rare' ? 'mythic' : key;
  }

  function newCompetitor(id, name) {
    return {
      id, name, countries: ['GB'], type: 'all', reputation: 4, minSales: 0, minQuantity: 1,
      blacklist: '', exactCondition: false, onePerSeller: false,
    };
  }

  function newPriceRule(id, name, source, profile) {
    return {
      id, name, source, profile, indicator: 'trend', selection: 'percentile', position: 20,
      minMatches: 1, minSellers: 1, strictLanguage: true, nmMatchesEx: false,
      percent: 100, offset: '0.00', round: 1, condition: false,
      operation: 'max', inputs: [], percentile: 50, requireAll: true, minInputs: 1,
    };
  }

  function pricingDefaults(game, meta) {
    const settings = meta.settings || {};
    const fallback = settings.min_price ?? '0.10';
    const rarities = String(game) === '22'
      ? ['Common', 'Uncommon', 'Rare', 'Epic', 'Showcase', 'Overnumbered', 'Signed Showcase', 'Radiance', 'Promo']
      : ['Basic Land', 'Token', 'Common', 'Uncommon', 'Rare', 'Mythic', 'Epic', 'Legendary', 'Special', 'Masterpiece'];
    const floors = [{ rarity: 'Other', regular: fallback, foil: fallback }];
    for (const rarity of rarities) {
      const native = settings.minimums?.[rarityKey(rarity).replaceAll(' ', '_')];
      floors.push({ rarity, regular: native?.regular ?? '', foil: native?.foil ?? '' });
    }
    const professional = { ...newCompetitor('pro', 'UK Professional 2000+'), type: 'professional', reputation: 2, minSales: 2000 };
    const everyone = newCompetitor('all', 'UK All Competitors 0+');
    const pro15 = { ...newPriceRule('pro15', 'UK Pro · P15 − 0.02', 'offers', 'pro'), position: 15, offset: '-0.02' };
    const all20 = { ...newPriceRule('all20', 'UK All · P20 − 0.02', 'offers', 'all'), offset: '-0.02' };
    const trend = { ...newPriceRule('trend120', '120% Trend', 'guide', 'pro'), percent: 120 };
    const listing = { ...newPriceRule('listing', 'Listing Strategy', 'compare', 'pro'), inputs: ['pro15', 'all20'] };
    return {
      version: 1, game: String(game), currency: meta.currency, active: 'listing', foilRule: '',
      competitors: [professional, everyone], rules: [listing, pro15, all20, trend], floors,
      conditions: { MT: 100, NM: 100, EX: 90, GD: 80, LP: 70, PL: 55, PO: 40, ...settings.conditions },
      strictMarket: false, gbpRate: '', marketSource: 'manabase', ownSeller: '',
      reviewDrop: 20, reviewSpread: 0, splitMarkets: true, zeroFoilUsesRegular: false,
    };
  }

  function validatePricing(config, game, currency, countries) {
    if (config?.version !== 1 || config.game !== String(game) || config.currency !== currency || !['EUR', 'GBP'].includes(currency)) {
      throw new Error('配置版本、游戏或币种不匹配。请使用当前游戏和币种导出的配置。');
    }
    const integer = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
    const bool = (v) => typeof v === 'boolean';
    const validName = (v) => typeof v === 'string' && v.trim() && v.length <= 100;
    const checkList = (entries, label) => {
      if (!Array.isArray(entries) || !entries.length) throw new Error(`至少保留一个${label}。`);
      const ids = new Set(), names = new Set();
      for (const entry of entries) {
        if (!entry || typeof entry.id !== 'string' || !/^[\w-]{1,80}$/.test(entry.id) || ids.has(entry.id)) {
          throw new Error(`${label}的 ID 无效或重复。`);
        }
        if (!validName(entry.name) || names.has(normalName(entry.name))) throw new Error(`${label}名称不能为空或重复。`);
        ids.add(entry.id);
        names.add(normalName(entry.name));
      }
      return ids;
    };
    const profiles = checkList(config.competitors, '竞争对手组');
    const ids = checkList(config.rules, '定价策略');
    if (!['manabase', 'cardmarket'].includes(config.marketSource ?? 'manabase') ||
        typeof (config.ownSeller ?? '') !== 'string' || (config.ownSeller || '').length > 100 ||
        !integer(config.reviewDrop ?? 20, 0, 100) || !integer(config.reviewSpread ?? 0, 0, 1000) ||
        !bool(config.splitMarkets ?? true) || !bool(config.zeroFoilUsesRegular ?? false)) throw new Error('请检查报价来源、底价设置或复核阈值。');
    if (!ids.has(config.active) || (config.foilRule !== '' && !ids.has(config.foilRule)) || !bool(config.strictMarket)) {
      throw new Error('请检查当前定价策略和样本设置。');
    }
    if (config.gbpRate !== '' && (!/^\d+(?:\.\d{1,8})?$/.test(String(config.gbpRate)) || !(config.gbpRate > 0 && config.gbpRate <= 10))) {
      throw new Error('每欧元兑换的英镑数必须大于 0，最多保留 8 位小数。');
    }
    if (!CONDITIONS.every(c => integer(config.conditions?.[c], 1, 200))) throw new Error('品相系数须为 1–200 的整数。');
    if (!Array.isArray(config.floors) || config.floors[0]?.rarity !== 'Other') throw new Error('请保留 Other 兜底价。');
    const rarities = new Set();
    for (const row of config.floors) {
      const key = rarityKey(row?.rarity);
      if (!validName(row?.rarity) || rarities.has(key)) throw new Error('罕贵度名称不能为空或重复。');
      rarities.add(key);
      for (const finish of ['regular', 'foil']) {
        if (row[finish] === '' && key !== 'other') continue;
        const cents = minorUnits(row[finish]);
        if (cents == null || cents < 0) throw new Error(`${row.rarity} 的底价须为非负金额，最多两位小数。`);
      }
    }
    for (const p of config.competitors) {
      if (!Array.isArray(p.countries) || new Set(p.countries).size !== p.countries.length ||
          !p.countries.every(code => /^[A-Z]{2}$/.test(code) && Object.hasOwn(countries, code))) {
        throw new Error(`${p.name} 的卖家国家无效。`);
      }
      if (!Object.hasOwn(SELLER_TYPES, p.type) || !integer(p.reputation, 0, 5) ||
          !integer(p.minSales, 0, 100000000) || !integer(p.minQuantity, 1, 1000000) ||
          !bool(p.exactCondition) || !bool(p.onePerSeller) || typeof p.blacklist !== 'string') {
        throw new Error(`请检查 ${p.name} 的卖家筛选条件。`);
      }
    }
    const rules = new Map(config.rules.map(r => [r.id, r]));
    const pending = new Set(), done = new Set();
    function visit(id) {
      if (done.has(id)) return;
      const r = rules.get(id);
      if (!r) throw new Error('组合策略引用了不存在的策略。');
      if (pending.has(id)) throw new Error(`策略间有循环引用，请检查 ${r.name}。`);
      pending.add(id);
      if (!['offers', 'guide', 'compare'].includes(r.source) || !(minorUnits(r.percent) > 0 && r.percent <= 1000) ||
          minorUnits(r.offset) == null || ![1, 5, 10, 50, 100].includes(r.round) || !bool(r.condition)) {
        throw new Error(`请检查 ${r.name} 的倍率、加减金额和取整方式。`);
      }
      if (r.source === 'offers' && (!profiles.has(r.profile) || !Object.hasOwn(OFFER_MODES, r.selection) ||
          !integer(r.position, ['percentile', 'ptPercentile'].includes(r.selection) ? 0 : 1, r.selection === 'rank' ? 100000 : 100) ||
          !integer(r.minMatches, 1, 100000) || !integer(r.minSellers ?? 1, 1, 100000) ||
          !bool(r.strictLanguage ?? true) || !bool(r.nmMatchesEx ?? false))) {
        throw new Error(`请检查 ${r.name} 的竞争对手、排名和样本数。`);
      }
      if (r.source === 'guide' && !Object.hasOwn(GUIDE_LABELS, r.indicator)) throw new Error(`${r.name} 的 CM 参考价无效。`);
      if (r.source === 'compare') {
        if (!Object.hasOwn(PRICE_MODES, r.operation) || !integer(r.percentile, 0, 100) || !bool(r.requireAll) ||
            !Array.isArray(r.inputs) || r.inputs.length < 2 || new Set(r.inputs).size !== r.inputs.length) {
          throw new Error(`${r.name} 需要至少两个不同的输入和有效的比较方式。`);
        }
        if (r.operation !== 'first' && !r.requireAll && !integer(r.minInputs ?? 1, 1, r.inputs.length)) {
          throw new Error(`${r.name} 的最低有效报价数须为 1 到 ${r.inputs.length} 的整数。`);
        }
        for (const ref of r.inputs) {
          if (typeof ref !== 'string') throw new Error(`${r.name} 的输入无效。`);
          if (ref.startsWith('cm:') && Object.hasOwn(GUIDE_LABELS, ref.slice(3))) continue;
          visit(ref);
        }
      }
      pending.delete(id);
      done.add(id);
    }
    for (const id of ids) visit(id);
    return config;
  }

  function pricePlan(config, rootId) {
    const rules = new Map(config.rules.map(rule => [rule.id, rule]));
    const competitors = new Map(config.competitors.map(p => [p.id, { ...p,
      excluded: new Set([...sellerList(p.blacklist), normalName(config.ownSeller)].filter(Boolean)) }]));
    const ordered = new Map(), countries = new Set(), guides = new Set();
    // Named rules form a DAG. Evaluate a shared input only once, before all its consumers.
    function include(id) {
      if (ordered.has(id)) return;
      const rule = id.startsWith('cm:')
        ? { ...newPriceRule(id, `CM ${GUIDE_LABELS[id.slice(3)]}`, 'guide'), indicator: id.slice(3) }
        : rules.get(id);
      if (rule.source === 'compare') rule.inputs.forEach(include);
      if (rule.source === 'guide') guides.add(rule.indicator);
      if (rule.source === 'offers') {
        const profile = competitors.get(rule.profile);
        for (const code of profile.countries.length ? profile.countries : ['ALL']) countries.add(code);
      }
      ordered.set(id, rule);
    }
    include(rootId);
    return { config, competitors, ordered, countries, guides, rootId };
  }

  function percentileIndex(length, percent) {
    return Math.max(0, Math.ceil(length * percent / 100) - 1);
  }

  function combinePrices(values, mode, percentile) {
    const sorted = [...values].sort((a, b) => a - b);
    if (mode === 'max') return sorted.at(-1);
    if (mode === 'min') return sorted[0];
    if (mode === 'mean') return Math.round(sorted.reduce((sum, v) => sum + v, 0) / sorted.length);
    if (mode === 'median') {
      const center = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[center] : Math.round((sorted[center - 1] + sorted[center]) / 2);
    }
    return sorted[percentileIndex(sorted.length, percentile)];
  }

  function matchOffers(offers, profile, item, rule = {}) {
    const condition = CONDITIONS.indexOf(item.condition);
    const worst = rule.nmMatchesEx && item.condition === 'NM' && !profile.exactCondition ? CONDITIONS.indexOf('EX') : condition;
    const results = [];
    const ids = new Set();
    for (const offer of offers) {
      const seller = normalName(offer.seller);
      const grade = CONDITIONS.indexOf(offer.condition);
      const price = minorUnits(offer.price);
      if (!seller || profile.excluded.has(seller) || offer.own || offer.signed || offer.altered || offer.playset) continue;
      if (grade < 0 || grade > worst || (profile.exactCondition && grade !== condition) || !(price > 0)) continue;
      if (profile.countries.length && !profile.countries.includes(offer.country)) continue;
      if (offer.foil != null && offer.foil !== item.foil) continue;
      if (offer.language_id != null && offer.language_id !== item.language_id &&
          !(rule.strictLanguage === false && offer.language_id === 1)) continue;
      if (offer.id && item.article_id && String(offer.id) === String(item.article_id)) continue;
      if (!Number.isInteger(offer.quantity) || offer.quantity < profile.minQuantity) continue;
      if (profile.minSales && (!Number.isInteger(offer.sales) || offer.sales < profile.minSales)) continue;
      if (profile.reputation && (!Number.isInteger(offer.rating) || offer.rating < 1 || offer.rating > profile.reputation)) continue;
      if (profile.type === 'professional' && ![1, 2].includes(offer.commercial)) continue;
      if (profile.type === 'powerseller' && offer.commercial !== 2) continue;
      if (profile.type === 'private' && offer.commercial !== 0) continue;
      if (offer.id != null && ids.has(String(offer.id))) continue;
      if (offer.id != null) ids.add(String(offer.id));
      results.push({ seller, name: offer.seller, cents: price, country: offer.country });
    }
    results.sort((a, b) => a.cents - b.cents);
    if (!profile.onePerSeller) return results;
    const sellers = new Set();
    return results.filter(offer => {
      if (sellers.has(offer.seller)) return false;
      sellers.add(offer.seller);
      return true;
    });
  }

  function offerScopes(profile, item, rule) {
    const codes = profile.countries.length ? profile.countries : ['ALL'];
    return rule.strictLanguage === false && item.language_id !== 1
      ? [...codes, ...codes.map(code => `${code}:en`)] : codes;
  }

  // Ask once for the union of the inputs sharing a printing. Reapply each group's
  // actual restrictions after collecting the offers, before determining any rank.
  function planQuoteBatch(entries, config) {
    const plans = new Map(), requests = new Map();
    for (const entry of entries) {
      const { item } = entry;
      const id = item.foil && config.foilRule ? config.foilRule : config.active;
      if (!plans.has(id)) plans.set(id, pricePlan(config, id));
      entry.plan = plans.get(id);
      entry.scopes = new Map();
      for (const rule of entry.plan.ordered.values()) {
        if (rule.source !== 'offers') continue;
        const profile = entry.plan.competitors.get(rule.profile);
        const condition = rule.nmMatchesEx && item.condition === 'NM' && !profile.exactCondition ? 'EX' : item.condition;
        for (const scope of offerScopes(profile, item, rule)) {
          const country = scope.split(':')[0];
          const language = scope.endsWith(':en') ? 1 : item.language_id;
          const identity = { product_id: item.product_id, language_id: language, foil: item.foil };
          const key = `${marketKey(identity)}:${country}`;
          const query = requests.get(key) || {
            ...identity, country, key, game: config.game, currency: config.currency, condition,
            type: profile.type, reputation: profile.reputation || 5,
          };
          if (CONDITIONS.indexOf(condition) > CONDITIONS.indexOf(query.condition)) query.condition = condition;
          if (profile.type !== query.type) query.type = 'all';
          query.reputation = Math.max(query.reputation, profile.reputation || 5);
          requests.set(key, query);
          entry.scopes.set(scope, query);
        }
      }
    }
    return requests;
  }

  function pricingProfile(data, game, currency, countries) {
    if (data?.format === 'p9-pricing-profile-set-v1') {
      const selected = data.games?.[String(game)];
      if (!selected || !data.common) throw new Error('配置包中没有当前游戏的底价和策略。');
      data = { ...data.common, game: String(game), floors: selected.floors, active: selected.active };
    }
    validatePricing(data, game, currency, countries);
    return {
      marketSource: 'manabase', ownSeller: '', reviewDrop: 20, reviewSpread: 0,
      splitMarkets: true, zeroFoilUsesRegular: false, ...data,
      rules: data.rules.map(rule => ({ minSellers: 1, minInputs: 1, strictLanguage: true, nmMatchesEx: false, ...rule })),
    };
  }

  function offerReference(rule, profile, item, markets, strictMarket) {
    const requested = offerScopes(profile, item, rule);
    const offers = [];
    const limited = [];
    let incomplete = false, segments = 0, split = false;
    for (const code of requested) {
      const quote = markets.get(code);
      if (!quote || quote.error) return { reason: `${code} · ${quote?.error || '未取得报价'}`,
        sample: quote?.limited ? '行情不全，已跳过' : '', incomplete: !!quote?.limited };
      if (quote.direct) {
        segments += quote.segments || 1;
        if (quote.segments > 1) split = true;
      }
      if (quote.limited) limited.push(code);
      if (quote.incomplete) incomplete = true;
      offers.push(...quote.offers);
    }
    const sample = limited.length ? `${limited.join('/')} ${incomplete ? '行情截断或漏项，可能缺少更低价' : '只返回低价样本'}` : '';
    if (sample && (strictMarket || rule.selection !== 'rank' || incomplete)) {
      return { reason: `${sample}，无法确认排名。请用 Cardmarket 分页或完整快照。`, sample, incomplete };
    }
    const matched = matchOffers(offers, profile, item, rule);
    const count = matched.length;
    const shops = new Set(matched.map(offer => offer.seller)).size;
    const source = split ? `CM 分组 ${segments} 组 · ` : segments ? 'CM 分页 · ' : '';
    const stats = `${profile.name} · ${source}匹配 ${count}/${offers.length} · ${shops} 家`;
    const evidence = { sample, incomplete, count, shops, total: offers.length, segments };
    if (count < rule.minMatches) return { ...evidence, reason: `${stats}，至少需 ${rule.minMatches} 条` };
    if (shops < (rule.minSellers ?? 1)) return { ...evidence, reason: `${stats}，至少需 ${rule.minSellers} 家` };
    if (sample && count < rule.position) return { ...evidence, reason: `${stats}，样本不足以确定第 ${rule.position} 条` };
    const rank = rule.selection === 'rank' ? Math.min(count, rule.position)
      : rule.selection === 'ptPercentile' ? Math.min(count, Math.floor(count * rule.position / 100) + 1)
      : percentileIndex(count, rule.position) + 1;
    if (rule.selection === 'cheapestMean') {
      const average = combinePrices(matched.slice(0, rank).map(o => o.cents), 'mean');
      return { ...evidence, rank, base: average, detail: `${stats} · 前 ${rule.position}% 均价（${rank} 条）` };
    }
    const offer = matched[rank - 1];
    const position = rule.selection === 'rank' ? `第 ${rule.position} 低` : `${rule.selection === 'ptPercentile' ? 'PT ' : ''}P${rule.position}`;
    return { ...evidence, rank, base: offer.cents, detail: `${stats} · ${position} → #${rank} · ${offer.name} (${offer.country})` };
  }

  function calculatePrice(plan, item, markets = new Map()) {
    const { config, ordered, competitors, rootId } = plan;
    const trace = new Map();
    const finish = item.foil ? 'foil' : 'regular';
    const floorRow = config.floors.find(f => rarityKey(f.rarity) === rarityKey(item.rarity));
    const selectedFloor = minorUnits(floorRow?.[finish]) == null ? config.floors[0] : floorRow;
    const regularMinimum = !!(item.foil && config.zeroFoilUsesRegular && minorUnits(selectedFloor.foil) === 0);
    const floor = Math.max(2, regularMinimum ? minorUnits(selectedFloor.regular) ?? minorUnits(config.floors[0].regular)
      : minorUnits(selectedFloor[finish]));
    const outcome = { floor, regularMinimum, trace, cents: null, limited: false, partial: false, fallback: false };
    if (item.currency !== config.currency || !CONDITIONS.includes(item.condition) || typeof item.foil !== 'boolean') {
      return { ...outcome, reason: '币种、品相或卡面类型不匹配' };
    }
    if (item.signed || item.altered || item.playset) return { ...outcome, reason: '签名、改画或套牌需单独核价' };
    if (!item.rarity && config.floors.slice(1).some(row => row[finish] !== '')) {
      return { ...outcome, reason: '缺少罕贵度，无法核对底价' };
    }
    for (const rule of ordered.values()) {
      let ref, dependencies = [];
      if (rule.source === 'guide') {
        const base = minorUnits(item.guides?.[rule.indicator]);
        ref = base > 0
          ? { base, detail: `CM ${GUIDE_LABELS[rule.indicator]} · ${item.guideInfo?.[rule.indicator] || finish}` }
          : { reason: item.guideError || `无 ${finish} ${GUIDE_LABELS[rule.indicator]} 报价` };
      } else if (rule.source === 'offers') {
        ref = offerReference(rule, competitors.get(rule.profile), item, markets, config.strictMarket);
      } else {
        dependencies = rule.inputs.map(id => trace.get(id));
        const valid = dependencies.filter(t => t.cents != null);
        const missing = rule.inputs.length - valid.length;
        const required = rule.operation === 'first' ? 1 : rule.requireAll ? rule.inputs.length : rule.minInputs ?? 1;
        const method = rule.operation === 'percentile' ? `P${rule.percentile}` : PRICE_MODES[rule.operation];
        if (rule.operation === 'first' && valid.length) {
          const position = dependencies.indexOf(valid[0]) + 1;
          ref = { base: valid[0].cents, detail: `优先级 #${position} · ${valid[0].name}`, fallback: position > 1 };
          dependencies = [valid[0]];
        } else if (valid.length < required) {
          ref = { reason: `${method} · ${missing}/${rule.inputs.length} 个输入缺价，至少需 ${required} 项有效价` };
        } else {
          const base = combinePrices(valid.map(t => t.cents), rule.operation, rule.percentile);
          const orderedInputs = [...valid].sort((a, b) => a.cents - b.cents);
          let contributors = valid;
          if (rule.operation === 'median') {
            contributors = orderedInputs.slice(Math.floor((valid.length - 1) / 2), Math.floor(valid.length / 2) + 1);
          } else if (rule.operation !== 'mean') contributors = valid.filter(t => t.cents === base);
          const used = contributors.map(t => t.name).join(' / ');
          ref = { base, partial: missing > 0,
            detail: `${method} · 有效 ${valid.length}/${rule.inputs.length} · 取自 ${used}${missing ? ` · 跳过 ${missing} 项` : ''}` };
          if (config.reviewSpread > 0 && valid.length > 1) {
            // Differences entirely below the applicable floor do not affect the listing price.
            const prices = valid.map(t => Math.max(t.cents, floor));
            const low = Math.min(...prices), high = Math.max(...prices);
            ref.wideSpread = 100 * (high - low) >= config.reviewSpread * low;
            if (ref.wideSpread) ref.detail += ` · 输入价差 ${Math.floor(100 * (high - low) / low)}%`;
          }
        }
      }
      const line = { ...ref, name: rule.name, cents: null, limited: !!ref.sample };
      for (const flag of ['limited', 'incomplete', 'partial', 'fallback', 'wideSpread']) {
        if (dependencies.some(input => input[flag])) line[flag] = true;
        if (rule.id === rootId && line[flag]) outcome[flag] = true;
      }
      if (ref.base != null) {
        // Keep basis points and condition factors exact until the rule's rounding step.
        const factor = rule.condition ? config.conditions[item.condition] : 100;
        const scaled = ref.base * minorUnits(rule.percent) * factor + minorUnits(rule.offset) * 1000000;
        const cents = Math.max(0, Math.round(scaled / (1000000 * rule.round)) * rule.round);
        if (cents > 10000000) line.reason = '计算值超过 100,000';
        else line.cents = cents;
        line.factor = factor;
      }
      trace.set(rule.id, line);
    }
    const final = trace.get(rootId);
    if (final.cents == null) return { ...outcome, reason: final.reason };
    const cents = Math.max(floor, final.cents), old = minorUnits(item.price), threshold = config.reviewDrop ?? 20;
    const largeDrop = threshold > 0 && old > cents && 100 * (old - cents) >= threshold * old;
    const reviewFloor = String(config.game) === '22' && ['signed showcase', 'overnumbered'].includes(rarityKey(item.rarity)) &&
      !(minorUnits(floorRow?.[finish]) > 0);
    return { ...outcome, cents, floored: final.cents < floor, beforeFloor: final.cents, largeDrop, reviewFloor };
  }

  function pricingItem(row, meta, scope) {
    const draft = scope === 'draft';
    const language = meta.languages.find(l => draft ? l.id === row.language_id : l.name === row.language);
    const item = {
      ...row, source: draft ? 'draft' : row.source, product_id: draft ? row.cm_product_id : row.product_id,
      language_id: language?.id, language: language?.name || row.language, currency: draft ? meta.currency : row.currency,
      guides: {}, guideInfo: {},
    };
    if (draft && row.rarity === '') item.rarity = 'Other';
    for (const key of Object.keys(GUIDE_LABELS)) {
      const value = draft ? (key === meta.settings.indicator ? row.guide : null) : row.guide?.[key];
      if (minorUnits(value) > 0) {
        item.guides[key] = value;
        item.guideInfo[key] = ['Manabase', row.guide_date].filter(Boolean).join(' · ');
      }
    }
    return item;
  }

  function priceEligibility(item, game, currency) {
    if (!Number.isSafeInteger(item.id) || item.id < 1 || !Number.isSafeInteger(item.product_id) || item.product_id < 1 ||
        !Number.isInteger(item.quantity) || item.quantity < 1) return '缺少有效的卡牌或库存编号';
    if (item.source === 'draft') {
      if (!['draft', 'failed'].includes(item.status) || item.cm_article_id) return '仅可更新未上架草稿';
    } else if (!['local', 'cardmarket'].includes(item.source) || String(item.game_id) !== String(game) || item.sealed !== false) {
      return '仅支持当前游戏的单卡库存';
    }
    if (item.source === 'cardmarket' && (!item.article_id || !item.version)) return '缺少在售编号或库存版本';
    if (!Number.isInteger(item.language_id) || item.language_id < 1) return '无法匹配卡牌语言';
    if (item.currency !== currency || !CONDITIONS.includes(item.condition) || typeof item.foil !== 'boolean') return '币种、品相或卡面类型不匹配';
    if (item.signed || item.altered || item.playset) return '签名、改画或套牌需单独核价';
    if (item.price != null && minorUnits(item.price) == null) return '原价格式异常';
    return '';
  }

  function checkedMarket(data, item, country) {
    const { filters, market } = data;
    if (data.currency !== item.currency || data.currency_confirmed === false) return { error: '报价币种不符或未确认' };
    if (filters?.language_id !== item.language_id || filters.foil !== item.foil || filters.signed !== false ||
        filters.altered !== false || filters.condition !== 'ALL' || market?.country !== country) {
      return { error: '返回的国家、语言、品相或卡面不符' };
    }
    if (market.loading || data.seller_status?.state === 'syncing') return { error: '行情同步中，请稍后重试', loading: true };
    if (market.error || !Array.isArray(market.offers)) return { error: market.error || '缺少挂单数据' };
    const incomplete = !!(market.capped || market.skipped);
    return { offers: market.offers, limited: incomplete || market.offers.length >= MARKET_LIMIT, incomplete, updated: market.updated_at };
  }

  function marketKey(item) {
    return `${item.product_id}:${item.language_id}:${item.foil ? 'foil' : 'regular'}`;
  }

  // Optional user-supplied listings cover offers beyond the product panel's 15-row window.
  function parseOfferFile(data, game, currency, now = Date.now()) {
    const captured = Date.parse(data?.asOf);
    if (data?.version !== 1 || String(data.game) !== String(game) || data.currency !== currency || !Array.isArray(data.cards) ||
        !data.cards.length || !Number.isFinite(captured) || captured > now + 300000 || now - captured > 86400000 ||
        typeof data.ownSeller !== 'string' || !data.ownSeller.trim()) {
      throw new Error('请提供同一游戏、同一币种、24 小时内的报价文件，包含本店卖家名。');
    }
    const byCard = new Map();
    for (const card of data.cards) {
      if (!Number.isSafeInteger(card?.product_id) || card.product_id < 1 || !Number.isInteger(card.language_id) ||
          card.language_id < 1 || typeof card.foil !== 'boolean' || !Array.isArray(card.offers) || byCard.has(marketKey(card))) {
        throw new Error('报价文件中卡牌编号、语言或闪卡属性无效，或同一版本重复出现。');
      }
      for (const offer of card.offers) {
        if (typeof offer?.seller !== 'string' || !offer.seller.trim() || !/^[A-Z]{2}$/.test(offer.country) ||
            ![0, 1, 2].includes(offer.commercial) || !Number.isInteger(offer.sales) || offer.sales < 0 ||
            !Number.isInteger(offer.rating) || offer.rating < 0 || offer.rating > 5 ||
            !Number.isInteger(offer.quantity) || offer.quantity < 1 || !CONDITIONS.includes(offer.condition) ||
            !(minorUnits(offer.price) > 0) || (offer.currency && offer.currency !== currency)) {
          throw new Error(`产品 #${card.product_id} 的卖家、品相、库存或金额无效。`);
        }
      }
      byCard.set(marketKey(card), card.offers.filter(o => normalName(o.seller) !== normalName(data.ownSeller)));
    }
    return { byCard, captured };
  }

  function guideForFinish(entry, foil, rate) {
    const result = {};
    const scaledRate = Math.round(rate * 1e8);
    for (const key of Object.keys(GUIDE_LABELS)) {
      const cents = minorUnits(entry?.[foil ? `${key}-foil` : key]);
      if (cents > 0) result[key] = (Math.round(cents * scaledRate / 1e8) / 100).toFixed(2);
    }
    return result;
  }

  function pricingApi(root, request = fetch) {
    const game = root.dataset.game;
    const rarityBySet = new Map();
    let expansionList;
    if (!/^\d+$/.test(game) || !root.dataset.csrf) throw new Error('请重新登录 Manabase 并刷新页面。');
    async function api(path, { method = 'GET', body, signal } = {}) {
      const headers = { Accept: 'application/json' };
      if (path.startsWith('/listing/')) headers['X-Lister-Game'] = game;
      if (path.startsWith('/stock/')) headers['X-Stock-Game'] = game;
      if (method !== 'GET') {
        headers['Content-Type'] = 'application/json';
        headers['X-CSRFToken'] = root.dataset.csrf;
      }
      const timeout = AbortSignal.timeout(30000);
      const response = await request(path, {
        method, headers, body: body == null ? undefined : JSON.stringify(body),
        cache: 'no-store', credentials: 'same-origin', redirect: 'error',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload) {
        const failure = new Error(response.status === 429 ? 'Manabase 请求频率受限，请稍后继续。' :
          payload?.error || `Manabase 返回异常（HTTP ${response.status}），请检查登录状态。`);
        failure.status = response.status;
        throw failure;
      }
      return payload;
    }
    return {
      game,
      state: signal => api('/listing/api/state', { signal }),
      draft: async (batch, signal) => {
        const data = await api(`/listing/api/batches/${batch}/items`, { signal });
        if (data.batch?.id !== batch || !Array.isArray(data.items)) throw new Error('草稿标签已变动，请刷新。');
        return data.items;
      },
      stock: async (params, signal) => {
        const data = await api(`/stock/api/items?${new URLSearchParams(params)}`, { signal });
        if (!Array.isArray(data.items) || data.page !== params.page || !Number.isInteger(data.pages) ||
            !Number.isInteger(data.total)) throw new Error('库存分页已变动，请重新预览。');
        return data;
      },
      expansions: async signal => expansionList ??= (await api('/listing/api/expansions', { signal })).expansions,
      setRarities: async (id, signal) => {
        if (!rarityBySet.has(id)) {
          const data = await api(`/listing/api/expansions/${id}/cards?sort=number`, { signal });
          rarityBySet.set(id, new Map(data.cards.map(c => [c.cm_product_id, c.rarity])));
        }
        return rarityBySet.get(id);
      },
      market: async (item, country, signal) => {
        const data = await api(`/products/${item.product_id}/market`, {
          method: 'POST', signal, body: { foil: item.foil, language_id: item.language_id, country },
        });
        return checkedMarket(data, item, country);
      },
      saveDraft: (batch, ids, price) => api(`/listing/api/batches/${batch}/items`, {
        method: 'PATCH', body: { ids, changes: { price } },
      }),
      saveStock: (item, price) => {
        if (item.source === 'cardmarket' && item.version && item.article_id) {
          return api(`/stock/api/cardmarket/${item.id}/listing`, {
            method: 'PATCH', body: { version: item.version, changes: { price }, confirmed: true },
          });
        }
        if (item.source !== 'local') throw new Error('无法确认库存来源。');
        // ManaBase-only stock uses the native edit form, including the unchanged fields.
        const { quantity, language_id, condition, foil, signed, altered, currency, location, comments } = item;
        return api(`/stock/api/local/${item.id}`, { method: 'PATCH', body: {
          price, quantity, language_id, condition, foil, signed: !!signed, altered: !!altered, currency,
          location: location ?? '', comments: comments ?? '',
        } });
      },
    };
  }

  async function readStock(api, params, allPages, signal) {
    const first = await api.stock(params, signal);
    if (!allPages) return first.items;
    const rows = [...first.items];
    for (let page = 2; page <= first.pages; page++) {
      const part = await api.stock({ ...params, page }, signal);
      if (part.total !== first.total || part.pages !== first.pages) throw new Error('读取途中库存发生变化，请重新预览。');
      rows.push(...part.items);
    }
    if (rows.length !== first.total || new Set(rows.map(i => `${i.source}:${i.id}`)).size !== first.total) {
      throw new Error('库存行有重复或遗漏，请重新预览。');
    }
    return rows;
  }

  function currentBatch(root, meta) {
    const tabs = [...root.querySelectorAll('#ls-tabs [role="tab"]')];
    const index = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
    const batch = meta.batches[index];
    if (!batch || !Number.isSafeInteger(batch.id) || text(tabs[index].firstElementChild) !== textValue(batch.name) ||
        tabs.length !== meta.batches.length) throw new Error('当前草稿标签与 Manabase 不同步，请刷新。');
    return batch;
  }

  function textValue(value) {
    return String(value ?? '').trim().replace(/\s+/g, ' ');
  }

  function filterDraft(items, root, scope) {
    const selected = new Set([...root.querySelectorAll('#ls-rows input[data-select]:checked')].map(e => Number(e.closest('tr').dataset.id)));
    const query = root.querySelector('#ls-filter').value.trim().toLowerCase();
    const finish = root.querySelector('#ls-finish-filter').value;
    const status = root.querySelector('#ls-status-filter').value;
    const filtered = items.filter(item => {
      if (finish !== 'all' && item.foil !== (finish === 'foil')) return false;
      const state = item.status === 'draft' && item.price == null ? 'unpriced' : item.status;
      if (status === 'problem' ? !['failed', 'unknown', 'unpriced'].includes(state) : status !== 'all' && status !== state) return false;
      return !query || [item.name, item.expansion, item.code, item.number, item.location, item.comment]
        .some(value => String(value ?? '').toLowerCase().includes(query));
    });
    let pool = scope === 'all' ? items : filtered;
    if (scope === 'selected') {
      const count = Number(text(root.querySelector('#ls-selected-count')).replace(/\D/g, ''));
      if (!count) throw new Error('请先在 Listing Studio 勾选行。');
      if (root.querySelector('#ls-select-all').checked && count === filtered.length &&
          filtered.filter(i => selected.has(i.id)).length === selected.size) {
        pool = filtered;
      } else {
        pool = items.filter(i => selected.has(i.id));
        if (pool.length !== count) throw new Error('部分勾选行被隐藏，请展开全部行或使用筛选范围。');
      }
    }
    return pool.filter(i => ['draft', 'failed'].includes(i.status) && !i.cm_article_id);
  }

  function stockParams(root, allPages) {
    const el = key => root.querySelector(`#stock-${key}`);
    const active = root.querySelector('[data-kind][aria-pressed="true"]');
    const heading = text(el('heading'));
    const page = Number(/Page\s+([\d,]+)/i.exec(text(el('page')))?.[1].replaceAll(',', ''));
    if (active?.dataset.kind !== 'singles' || !heading || !page || el('results').getAttribute('aria-busy') === 'true') {
      throw new Error('请在 Singles 等待库存加载完成。');
    }
    return {
      kind: 'singles', source: el('source').value, q: el('query').value, location: el('location').value,
      condition: el('condition').value, finish: el('finish').value, shelves: el('shelves').value,
      set: heading === 'All sets' ? '' : heading, sort: el('sort').value,
      direction: text(el('direction')).includes('↓') ? 'desc' : 'asc', page: allPages ? 1 : page,
    };
  }

  // The public guide contains both finishes in EUR. Only the game number goes off-site.
  function downloadReference(url, signal) {
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      let handle;
      const abort = () => { reject(signal.reason); handle?.abort?.(); };
      const cleanup = () => signal?.removeEventListener('abort', abort);
      const fail = () => {
        cleanup();
        reject(new Error(`无法读取 ${new URL(url).hostname}，请检查 Tampermonkey 的站点授权。`));
      };
      if (typeof GM_xmlhttpRequest !== 'function') return fail();
      signal?.addEventListener('abort', abort, { once: true });
      handle = GM_xmlhttpRequest({
        method: 'GET', url, anonymous: true, timeout: 45000,
        onload: response => { cleanup(); response.status === 200 ? resolve(response.responseText) : fail(); },
        ontimeout: fail, onerror: fail, onabort: fail,
      });
    });
  }

  const dailyReferences = new Map();
  async function dailyReference(key, load) {
    const date = new Date().toISOString().slice(0, 10);
    const previous = dailyReferences.get(key);
    if (previous?.date === date) return previous.value;
    const value = await load();
    dailyReferences.set(key, { date, value });
    return value;
  }

  async function publicGuide(config, download = downloadReference) {
    const byProduct = await dailyReference(`cm:${config.game}`, async () => {
      const url = `https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_${config.game}.json`;
      const data = JSON.parse(await download(url));
      if (!Array.isArray(data.priceGuides) || !data.priceGuides.length || !Number.isFinite(Date.parse(data.createdAt))) {
        throw new Error('Cardmarket 价格文件格式异常。');
      }
      return { entries: new Map(data.priceGuides.map(r => [r.idProduct, r])), date: data.createdAt.slice(0, 10) };
    });
    let fx = { rate: 1, label: 'EUR' };
    if (config.currency === 'GBP') {
      fx = config.gbpRate !== '' ? { rate: Number(config.gbpRate), label: `自定汇率 ${config.gbpRate}` }
        : await dailyReference('ecb:gbp', async () => {
          const xml = await download('https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml');
          const rate = Number(/currency=['"]GBP['"]\s+rate=['"]([\d.]+)['"]/.exec(xml)?.[1]);
          const date = /time=['"]([\d-]+)['"]/.exec(xml)?.[1];
          if (!date || !(rate > 0 && rate <= 10)) throw new Error('无法确认 ECB 英镑汇率。');
          return { rate, label: `ECB ${date} × ${rate}` };
        });
    }
    return { ...byProduct, ...fx };
  }

  async function fillPriceData(api, entries, config, signal, status) {
    const needGuide = entries.filter(({ item, plan }) => [...plan.guides].some(key => !item.guides[key]));
    if (needGuide.length) {
      status('读取 Cardmarket 每日价格和币种信息…');
      try {
        const guide = await publicGuide(config, url => downloadReference(url, signal));
        for (const { item, plan } of needGuide) {
          const values = guideForFinish(guide.entries.get(item.product_id), item.foil, guide.rate);
          for (const key of plan.guides) {
            if (item.guides[key] || !values[key]) continue;
            item.guides[key] = values[key];
            item.guideInfo[key] = `${guide.date} · ${guide.label}`;
          }
        }
      } catch (error) {
        for (const { item } of needGuide) item.guideError = error.message;
      }
    }
    signal.throwIfAborted();
    const missing = entries.map(e => e.item).filter(i => !i.rarity && i.expansion);
    if (!missing.length) return;
    status('按系列和 Cardmarket 产品编号核对罕贵度…');
    const sets = await api.expansions(signal);
    const wanted = new Map();
    for (const item of missing) {
      if (!wanted.has(item.expansion)) wanted.set(item.expansion, []);
      wanted.get(item.expansion).push(item);
    }
    for (const [name, items] of wanted) {
      for (const set of sets.filter(s => s.name === name && Number.isSafeInteger(s.id))) {
        signal.throwIfAborted();
        const lookup = await api.setRarities(set.id, signal);
        for (const item of items) {
          // Blank rarity on a known printing (e.g. a promo) is an explicit fallback.
          if (lookup.has(item.product_id)) item.rarity ||= lookup.get(item.product_id) || 'Other';
        }
      }
    }
  }

  function waitForMarket(ms, signal) {
    return new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const abort = () => { clearTimeout(timer); reject(signal.reason); };
      const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, ms);
      signal.addEventListener('abort', abort, { once: true });
    });
  }

  function quoteReader(api, file, cache) {
    let nextRequest = 0;
    async function remote(item, country, signal) {
      for (let attempt = 0; attempt < 2; attempt++) {
        // Share requests for both profiles, throttle new requests and respect the site's loading state.
        const start = Math.max(nextRequest, Date.now());
        nextRequest = start + 500;
        if (start > Date.now()) await waitForMarket(start - Date.now(), signal);
        signal.throwIfAborted();
        const quote = await api.market(item, country, signal);
        if (!quote.loading || attempt) return quote;
        await waitForMarket(5000, signal);
      }
    }
    return async (item, country, signal) => {
      const key = marketKey(item);
      if (file) {
        if (Date.now() - file.captured > 86400000) throw new Error('报价文件已过期，请重新导入。');
        const offers = file.byCard.get(key);
        if (!offers) return { error: '报价文件无此版本' };
        return { offers: offers.filter(o => country === 'ALL' || o.country === country), limited: false };
      }
      const cacheKey = `${key}:${country}`;
      const old = cache.get(cacheKey);
      if (old && Date.now() - old.time < 300000) return old.promise;
      const promise = remote(item, country, signal);
      cache.set(cacheKey, { time: Date.now(), promise });
      try {
        const quote = await promise;
        if (quote.error) cache.delete(cacheKey);
        return quote;
      } catch (error) {
        cache.delete(cacheKey);
        throw error;
      }
    };
  }

  async function previewPrices(entries, config, api, file, cache, controller, status, directFactory = cardmarketSession) {
    const { signal } = controller;
    const requests = planQuoteBatch(entries, config);
    const direct = !file && requests.size && config.marketSource === 'cardmarket'
      ? directFactory(requests, config, signal, status) : null;
    const read = quoteReader(api, file, cache);
    let next = 0, completed = 0, fatal;
    async function worker() {
      while (!signal.aborted && next < entries.length) {
        const entry = entries[next++];
        const markets = new Map();
        try {
          for (const [scope, query] of entry.scopes) {
            try {
              const quote = direct ? await direct.read(query) : await read(query, query.country, signal);
              markets.set(scope, quote);
            } catch (error) {
              if (direct || file || signal.aborted || [401, 403, 429].includes(error.status)) throw error;
              // The strategy decides whether a missing country can be replaced by an independent input.
              markets.set(scope, { error: error.message || '读取失败' });
            }
          }
          signal.throwIfAborted();
          entry.result = calculatePrice(entry.plan, entry.item, markets);
          entry.previewed = Math.min(Date.now(), ...[...markets.values()].filter(m => m.direct).map(m => m.captured));
        } catch (error) {
          if (signal.aborted) return;
          if (direct || file || [401, 403, 429].includes(error.status)) {
            fatal = error;
            controller.abort();
            return;
          }
          entry.result = { cents: null, reason: `读取失败 · ${error.message}`, trace: new Map() };
        }
        completed++;
        status(`已预览 ${completed} / ${entries.length}`, entry);
        if (completed % 40 === 0) await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
    try {
      await fillPriceData(api, entries, config, signal, status);
      await (direct ? worker() : Promise.all([worker(), worker()]));
      if (fatal) throw fatal;
      signal.throwIfAborted();
    } finally {
      direct?.close();
    }
  }

  function samePriceRow(before, after, checkPrice = true) {
    const fields = ['source', 'id', 'product_id', 'article_id', 'language_id', 'condition', 'foil',
      'quantity', 'signed', 'altered', 'playset', 'currency', 'game_id', 'cm_article_id', 'location', 'sealed'];
    if (!after || !fields.every(k => before[k] === after[k])) return false;
    if (before.source === 'local' && (before.comments ?? '') !== (after.comments ?? '')) return false;
    if (!checkPrice) return true;
    return before.status === after.status && before.version === after.version &&
      minorUnits(before.price) === minorUnits(after.price);
  }

  async function savePrices(entries, context, api, controls) {
    const { meta, batch } = context;
    const { ready, progress } = controls;
    const groups = new Map();
    for (const entry of entries) {
      const { item, result } = entry;
      if (!Number.isInteger(result?.cents) || result.cents < 2 || result.cents > 10000000 ||
          priceEligibility(item, api.game, meta.currency) || entry.saved || entry.failure) {
        throw new Error('部分行不符合写入条件，请重新预览。');
      }
      const key = batch ? result.cents : `${item.source}:${item.id}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }
    async function read(group) {
      const sample = group[0].item;
      const raw = batch ? await api.draft(batch.id) : await readStock(api, {
        kind: 'singles', source: sample.source, q: sample.name, sort: 'location', direction: 'asc', page: 1,
      }, true);
      const byId = new Map(raw.map(r => [r.id, pricingItem(r, meta, batch ? 'draft' : 'stock')]));
      return group.map(e => byId.get(e.item.id));
    }
    let count = 0;
    for (const group of groups.values()) {
      if (!ready()) break;
      const current = await read(group);
      if (!ready()) break;
      const valid = [];
      for (const [i, entry] of group.entries()) {
        if (!samePriceRow(entry.item, current[i]) || !Number.isFinite(entry.previewed) ||
            entry.previewed > Date.now() || Date.now() - entry.previewed > 1800000) {
          entry.failure = '原价、库存或预览时间已变，请重新预览';
          entry.selected = false;
        } else valid.push(entry);
      }
      if (!valid.length) {
        progress(count);
        continue;
      }
      const first = valid[0];
      const price = (first.result.cents / 100).toFixed(2);
      let failure;
      try {
        if (batch) await api.saveDraft(batch.id, valid.map(e => e.item.id), price);
        else await api.saveStock(current[0], price);
      } catch (error) {
        failure = error;
      }
      // A timeout may follow a successful write. Never retry a PATCH based on the response alone.
      let after;
      try {
        after = await read(valid);
      } catch (error) {
        failure ||= error;
      }
      for (const [i, entry] of valid.entries()) {
        const found = after?.[i];
        entry.selected = false;
        if (samePriceRow(entry.item, found, false) && minorUnits(found.price) === entry.result.cents &&
            (!batch || ['draft', 'failed'].includes(found.status))) {
          entry.saved = true;
          count++;
        } else entry.failure = `写入未确认，请重新读取${failure ? ` · ${failure.message}` : ''}`;
      }
      progress(count);
      if (valid.some(e => e.failure)) throw new Error('已停止。请核对未确认的行，再重新预览。');
    }
    return count;
  }

  function stockAccess(root) {
    const toggle = root.querySelector('#stock-edit-toggle');
    const live = !!toggle && !toggle.disabled && text(toggle) === 'Turn off' &&
      text(root.querySelector('#stock-edit-state')).includes('Live Cardmarket editing on');
    return {
      live, local: root.dataset.manage === 'yes',
      message: live ? '已开启实时编辑。请勾选要改价的库存行。' : toggle
        ? '在售价格只读。需写入时请先在库存页开启 Enable live editing。'
        : '此账号的在售价格只读，可预览并导出核价 CSV。',
    };
  }

  function pricingReport(entries) {
    const columns = ['source', 'row_id', 'product_id', 'article_id', 'name', 'expansion', 'number', 'rarity',
      'finish', 'language', 'condition', 'quantity', 'currency', 'old_price', 'new_price', 'minimum', 'strategy',
      'status', 'warnings', 'previewed_utc'];
    const amount = cents => cents == null ? '' : (cents / 100).toFixed(2);
    // Treat imported names and Manabase text as literal content in spreadsheet applications.
    const literal = value => /^[\s\uFEFF]*[=+@\-＝＋＠－]/u.test(String(value ?? '')) ? `'${value}` : value;
    const extra = new Map(), evidence = new Set();
    const rows = entries.map(({ item, blocked, result, plan, saved, failure, pending, previewed }) => {
      const old = minorUnits(item.price);
      const status = failure || blocked || result?.reason || (saved ? 'verified' : pending ? 'pending' :
        !result ? 'not previewed' : old === result.cents ? 'unchanged' : 'proposed');
      const warnings = [result?.floored && 'minimum applied', result?.partial && 'partial comparison', result?.fallback && 'backup used',
        result?.incomplete ? 'incomplete market' : result?.limited && 'low-price sample', result?.largeDrop && 'large drop',
        result?.reviewFloor && 'check rarity floor', result?.wideSpread && 'wide spread'].filter(Boolean).join(' / ');
      const row = {
        source: item.source, row_id: item.id, product_id: item.product_id, article_id: item.article_id,
        name: item.name, expansion: item.expansion, number: item.number, rarity: item.rarity,
        finish: item.foil === true ? 'Foil' : item.foil === false ? 'Regular' : '', language: item.language,
        condition: item.condition, quantity: item.quantity, currency: item.currency, old_price: amount(old),
        new_price: amount(result?.cents), minimum: amount(result?.floor), strategy: plan?.ordered.get(plan.rootId)?.name,
        status, warnings, previewed_utc: previewed ? new Date(previewed).toISOString() : '',
      };
      for (const column of columns) row[column] = literal(row[column]);
      for (const [id, line] of result?.trace || []) {
        if (!extra.has(id)) extra.set(id, `price | ${line.name} [${id}]`);
        row[extra.get(id)] = amount(line.cents);
        if (plan?.ordered.get(id)?.source !== 'offers') continue;
        const fields = { reference: amount(line.base), rank: line.rank, matched: line.count, sellers: line.shops,
          offers: line.total, cm_groups: line.segments || undefined, issue: line.reason || line.sample };
        for (const [key, value] of Object.entries(fields)) {
          const label = `${key} | ${line.name} [${id}]`;
          evidence.add(label);
          row[label] = literal(value);
        }
      }
      return row;
    });
    return serializeCsv(rows, [...columns, ...evidence, ...extra.values()]);
  }

  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined') module.exports = {
      CSV_COLUMNS, parseBoxCode, parseLabelText, extractPdf, planLabels, readPickGroup, formatOrderDate,
      splitPostcode, extractAddress, orderToCsvRow, serializeCsv, pickingIssues, readGroupOrders,
      findTrackingForm, saveTracking, shipOrder, addCollectionNotes,
      minorUnits, sellerList, pricingDefaults, newCompetitor, newPriceRule, validatePricing, pricePlan,
      matchOffers, checkedMarket, calculatePrice, parseOfferFile, guideForFinish, publicGuide,
      pricingItem, priceEligibility, pricingApi, readStock, filterDraft, stockParams, currentBatch,
      previewPrices, savePrices, samePriceRow, pricingReport, stockAccess, planQuoteBatch, pricingProfile,
      cardmarketUrl, cmAmount, cmCount, cmFieldsMatch, cmFilterState, cmOffer, cmQuote, cardmarketSession,
      cmInScope, cmSubqueries, cmCompleteQuote, collectCMPage,
    };
    return;
  }

  async function readOrder(orderId) {
    if (!/^\d{8,15}$/.test(orderId)) throw new Error('Invalid Cardmarket order number.');
    const response = await fetch(`/orders/${orderId}`, {
      cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`Could not load order #${orderId} (HTTP ${response.status}).`);
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    const root = doc.querySelector('main [data-order-detail]');
    if (text(root?.querySelector('h1')) !== `Order #${orderId}`) {
      throw new Error(`Manabase did not return the details for order #${orderId}.`);
    }
    return root;
  }

  async function readInBatches(items, read) {
    const results = [];
    for (let index = 0; index < items.length; index += 4) {
      results.push(...await Promise.allSettled(items.slice(index, index + 4).map(read)));
    }
    return results;
  }

  function labelPickButton(item, originalButtons) {
    const button = item.querySelector('button[data-pick].btn-success:not(.is-picked)');
    const count = Number(/^(\d+)x$/i.exec(text(item.querySelector('.ps-item-count')))?.[1]);
    if (!button || !Number.isSafeInteger(count) || count < 1) return;
    const previous = originalButtons.get(button);
    const decorated = previous?.dots.parentNode === button;
    if (decorated && button.dataset.p9PickQuantity === String(count)) return;
    const original = decorated ? previous : { nodes: [...button.childNodes], label: button.getAttribute('aria-label') };
    const dots = document.createElement('span');
    dots.className = 'p9-pick-dots';
    dots.setAttribute('aria-hidden', 'true');
    dots.textContent = '●'.repeat(count);
    button.replaceChildren('✓ Pick ', dots);
    button.setAttribute('aria-label', `Pick ${count} card${count === 1 ? '' : 's'}`);
    button.dataset.p9PickQuantity = String(count);
    original.dots = dots;
    originalButtons.set(button, original);
  }

  function installPickstream(pickstream) {
    const style = document.createElement('style');
    style.textContent = `
      #pickstream .ps-item-badges > [data-p9-box-code] {
        flex: none;
        padding: 0.22em 0.55em;
        border-radius: var(--radius-selector, 0.375rem);
        background: var(--color-primary, #fdb514);
        color: var(--color-primary-content, #1a1a1a);
        font-size: calc(14px * var(--ps-text-scale, 1));
        font-weight: 800;
        font-variant-numeric: tabular-nums;
        line-height: 1.1;
      }
      #pickstream button[data-p9-pick-quantity] { height: auto; min-height: 2rem; padding-block: 0.35em; }
      #pickstream .p9-pick-dots { overflow-wrap: anywhere; white-space: normal; letter-spacing: 0.08em; }`;
    document.head.append(style);

    const originalButtons = new WeakMap();
    const render = () => {
      const showBoxes = featureEnabled('show-box-codes');
      const showQuantity = featureEnabled('show-pick-quantity');
      for (const item of pickstream.querySelectorAll('.ps-item[data-article-id]')) {
        if (showQuantity) labelPickButton(item, originalButtons);
        if (!showBoxes) continue;
        const badges = item.querySelector('.ps-item-badges');
        if (!badges) continue;
        const note = item.querySelector('.ps-item-info > .ps-item-note:not(.ps-item-locations)');
        const code = parseBoxCode(note?.textContent);
        const existing = badges.querySelector(':scope > [data-p9-box-code]');
        if (!code) {
          existing?.remove();
          continue;
        }
        const badge = existing ?? document.createElement('span');
        if (badge.textContent !== code) {
          badge.textContent = code;
          badge.title = `Box code ${code}`;
        }
        if (!existing) {
          badge.dataset.p9BoxCode = '';
          const flag = badges.querySelector(':scope > .ps-lang');
          if (flag) flag.after(badge);
          else badges.append(badge);
        }
      }
    };
    // Pickstream replaces the card strip when views and filters change.
    const observer = new MutationObserver(() => {
      render();
      observer.takeRecords();
    });
    return () => {
      observer.disconnect();
      if (!featureEnabled('show-box-codes')) {
        pickstream.querySelectorAll('.ps-item-badges > [data-p9-box-code]').forEach((badge) => badge.remove());
      }
      if (!featureEnabled('show-pick-quantity')) {
        for (const button of pickstream.querySelectorAll('[data-p9-pick-quantity]')) {
          const original = originalButtons.get(button);
          if (original?.dots.parentNode === button) {
            button.replaceChildren(...original.nodes);
            if (original.label === null) button.removeAttribute('aria-label');
            else button.setAttribute('aria-label', original.label);
          }
          delete button.dataset.p9PickQuantity;
          originalButtons.delete(button);
        }
      }
      if (featureEnabled('show-box-codes') || featureEnabled('show-pick-quantity')) {
        render();
        observer.observe(pickstream, { childList: true, subtree: true, characterData: true });
      }
    };
  }

  if (location.origin === CM_ORIGIN) {
    serveCardmarketPage().catch(() => {});
    return;
  }
  if (location.origin !== ORIGIN || document.getElementById('p9-manabase')) return;
  const pickstream = document.querySelector('main #pickstream');
  const host = document.createElement('div');
  host.id = 'p9-manabase';
  host.lang = 'en';
  const ui = host.attachShadow({ mode: 'open' });
  ui.innerHTML = `
    <style>
      :host {
        all: initial;
        --p9-surface: var(--color-base-100, #fff);
        --p9-subtle-surface: var(--color-base-200, #fafafa);
        --p9-text: var(--color-base-content, #1a1a1a);
        --p9-border: var(--color-base-300, #eee);
        --p9-accent: var(--color-primary, #fdb514);
        --p9-accent-text: var(--color-primary-content, #1a1a1a);
        --p9-error: var(--color-error, #ae3d45);
        --p9-control-radius: var(--radius-field, 0.25rem);
        color: var(--p9-text);
        color-scheme: inherit;
        font-family: inherit;
        font-size: 14px;
        line-height: 1.5;
      }
      * { box-sizing: border-box; }
      button, input, input::file-selector-button { font: inherit; }
      button, input::file-selector-button {
        cursor: pointer;
        border: 1px solid color-mix(in oklab, var(--p9-subtle-surface), black 5%);
        border-radius: var(--p9-control-radius);
        background: var(--p9-subtle-surface);
        color: var(--p9-text);
        padding: 8px 13px;
      }
      input::file-selector-button { margin-inline-end: 8px; }
      button:hover:not(:disabled), input[type=file]:not(:disabled):hover::file-selector-button {
        background: color-mix(in oklab, var(--p9-subtle-surface), var(--p9-text) 7%);
      }
      button:disabled { opacity: 0.5; cursor: default; }
      button:focus-visible, input:focus-visible {
        outline: 2px solid var(--p9-text);
        outline-offset: 2px;
      }
      .primary, #launch {
        background: var(--p9-accent);
        color: var(--p9-accent-text);
        border-color: color-mix(in oklab, var(--p9-accent), black 5%);
      }
      .primary:hover:not(:disabled), #launch:hover {
        background: color-mix(in oklab, var(--p9-accent), var(--p9-accent-text) 7%);
      }
      #launch,#export-status{position:fixed;right:22px;z-index:2147483000;box-shadow:0 3px 12px #0003}
      #launch {
        bottom: 22px;
        padding: 11px 18px;
        font-weight: 600;
        width: max-content;
        max-width: 100%;
      }
      #launch[data-draggable] {
        cursor: grab;
        touch-action: none;
        user-select: none;
      }
      #launch[data-dragging] { cursor: grabbing; }
      #export-status{bottom:72px;max-width:min(420px,calc(100vw - 44px));margin:0}
      dialog {
        color: var(--p9-text);
        background: var(--p9-surface);
        border: 1px solid var(--p9-border);
        border-radius: var(--radius-box, 0.5rem);
        padding: 22px;
        width: min(1040px, 94vw);
        max-height: 90vh;
        box-shadow: 0 16px 70px #0004;
      }
      dialog:not([data-view="tracking"]){width:min(500px,94vw)}
      dialog::backdrop {
        background: color-mix(in srgb, var(--color-neutral, #1a1a1a), transparent 40%);
      }
      h2{font-size:20px;margin:0}
      p{margin:8px 0 15px}
      .muted, small { color: color-mix(in oklab, var(--p9-text), var(--p9-surface) 24%); }
      .row{display:flex;gap:12px;align-items:center;flex-wrap:wrap}.head,.footer{justify-content:space-between}
      .head{margin-bottom:8px}.footer{margin-top:16px}label{display:flex;gap:7px;align-items:center}
      input[type=checkbox]{accent-color:var(--p9-accent);width:16px;height:16px;flex:none}
      input[type=file]{max-width:100%}.options{margin:14px 0}
      .notice {
        padding: 10px 12px;
        border-radius: var(--p9-control-radius);
        background: color-mix(in oklab, var(--p9-surface), var(--color-info, var(--p9-accent)) 16%);
        overflow-wrap: anywhere;
      }
      .error {
        color: color-mix(in oklab, var(--p9-text), var(--p9-error) 45%);
        background: color-mix(in oklab, var(--p9-surface), var(--p9-error) 14%);
      }
      .table{overflow:auto;max-height:46vh;border:1px solid var(--p9-border);border-radius:var(--p9-control-radius)}
      table{border-collapse:collapse;width:100%;font-size:13px}
      th,td{text-align:left;white-space:nowrap;padding:10px 9px;border-bottom:1px solid var(--p9-border)}
      th{position:sticky;top:0;background:var(--p9-subtle-surface);font-weight:600}
      td:last-child{white-space:normal;min-width:180px}
      .blocked td:last-child {
        color: color-mix(in oklab, var(--p9-text), var(--color-warning, #b77516) 45%);
      }
      .saved td:last-child {
        color: color-mix(in oklab, var(--p9-text), var(--color-success, #27835a) 45%);
      }
      #close{padding:4px 10px;font-size:18px}small{display:block;margin-top:9px}[hidden]{display:none!important}
      #back{border:0;padding:0;margin:0 0 10px;background:transparent;font-size:13px}
      #back:hover:not(:disabled){text-decoration:underline}
      .menu{display:grid;gap:10px;margin:18px 0 4px}.menu button{padding:14px 16px;text-align:left;font-weight:600}
      .setting{padding:9px 0}
      .icon-credit{color:inherit}
      @media(max-width:550px){dialog{padding:15px}#launch,#export-status{right:14px}#launch{bottom:14px}}
    </style>
    <button id="launch" type="button">P9 Manabase</button>
    <p id="export-status" class="notice" role="status" hidden></p>
    <dialog aria-labelledby="title" data-view="menu">
      <div class="row head">
        <div><button id="back" type="button" hidden>← Back to Menu</button><h2 id="title">P9 Manabase</h2></div>
        <button id="close" type="button" aria-label="Close">×</button>
      </div>
      <section id="menu-view">
        <nav class="menu" aria-label="P9 Manabase menu">
          <button id="menu-pricing" class="primary" type="button" hidden>Pricing · 批量定价</button>
          <button id="menu-tracking" class="primary" type="button">Add Tracking Number</button>
          <button id="menu-settings" type="button">Settings</button>
        </nav>
        <small>Version ${VERSION}</small>
      </section>
      <section id="tracking-view" hidden>
        <div class="row">
          <input id="file" type="file" accept=".pdf,application/pdf" aria-label="Choose shipping label PDF">
          <button id="recheck" type="button" disabled>Reload Orders and Recheck</button>
        </div>
        <label class="options"><input id="overwrite" type="checkbox">Allow overwriting different tracking numbers</label>
        <p id="tracking-status" class="notice" role="status">Choose a Royal Mail label PDF and review the matched orders.</p>
        <div class="table" hidden>
          <table aria-label="Tracking preview">
            <thead><tr><th>Select</th><th>Page</th><th>Cardmarket Order ID</th><th>PDF Tracking</th><th>Current Tracking</th><th>Result</th></tr></thead>
            <tbody></tbody>
          </table>
        </div>
        <div class="row footer">
          <span class="muted">PDFs are read locally.</span>
          <div class="row">
            <button id="stop" type="button" hidden>Stop After Current Order</button>
            <button id="apply" class="primary" type="button" disabled>Add tracking to 0 selected orders</button>
          </div>
        </div>
      </section>
      <section id="settings-view" hidden>
        ${FEATURE_SETTINGS.map(({ id, label }) => `<label class="setting"><input id="${id}" type="checkbox">${label}</label>`).join('')}
        <small><a class="icon-credit" href="https://icons8.com/" target="_blank" rel="noopener noreferrer">Packing and shipping icons by Icons8</a></small>
      </section>
    </dialog>
    <dialog id="packing-dialog" aria-labelledby="packing-title" aria-describedby="packing-description packing-warning">
      <div class="row head"><h2 id="packing-title"></h2><button id="packing-cancel" type="button" aria-label="Cancel packing action">×</button></div>
      <p id="packing-description"></p>
      <p id="packing-warning" class="notice error" hidden></p>
      <div id="packing-choices" class="row"></div>
    </dialog>`;
  document.body.append(host);

  const get = (id) => ui.getElementById(id);
  const useGmStorage = typeof GM_getValue === 'function' && typeof GM_setValue === 'function';
  const featureEnabled = (id) => get(id).checked;
  for (const { id, key } of FEATURE_SETTINGS) {
    get(id).checked = useGmStorage ? GM_getValue(key, true) !== false : localStorage.getItem(key) !== 'false';
  }
  const dialog = ui.querySelector('dialog');
  const views = { menu: 'P9 Manabase', tracking: 'Add Tracking Number', settings: 'Settings' };
  let pdfReader;
  let rows = [];
  let busy = false;
  let applying = false;
  let stop = false;
  let exporting = false;
  let exportNoticeTimeout;
  let exportButton;

  function focusView(view) {
    const menuItem = featureEnabled('show-tracking') ? 'menu-tracking' : 'menu-settings';
    get({ menu: menuItem, tracking: 'file', settings: FEATURE_SETTINGS[0].id }[view]).focus();
  }

  function showView(view) {
    for (const name of Object.keys(views)) get(`${name}-view`).hidden = name !== view;
    dialog.dataset.view = view;
    get('title').textContent = views[view];
    get('back').hidden = view === 'menu';
    if (dialog.open) focusView(view);
  }

  function syncTrackingMenu() {
    const visible = featureEnabled('show-tracking');
    get('menu-tracking').hidden = !visible;
    if (!visible && dialog.dataset.view === 'tracking' && !applying) showView('menu');
  }

  function trackingStatus(message, failed = false) {
    get('tracking-status').textContent = message;
    get('tracking-status').classList.toggle('error', failed);
  }

  function ready(row) {
    return !row.blocked && !row.problem && !row.outcome && row.current !== null
      && row.current !== row.tracking && (!row.current || get('overwrite').checked);
  }

  function resultText(row) {
    if (row.outcome || row.blocked || row.problem) return row.outcome || row.blocked || row.problem;
    if (row.current === null) return 'Checking Manabase…';
    if (row.current === row.tracking) return 'Already matches; skipped.';
    if (!row.current) return 'Ready to add tracking.';
    return ready(row) ? 'Ready to replace tracking.' : 'Different tracking exists. Enable overwrite to select this order.';
  }

  function updateApply() {
    const count = rows.filter((row) => ready(row) && row.selected !== false).length;
    get('apply').disabled = !featureEnabled('show-tracking') || busy || count === 0;
    get('apply').textContent = `Add tracking to ${count} selected order${count === 1 ? '' : 's'}`;
  }

  function renderRows() {
    const tbody = ui.querySelector('tbody');
    tbody.replaceChildren();
    for (const row of rows) {
      const tr = tbody.insertRow();
      const select = document.createElement('input');
      select.type = 'checkbox';
      select.disabled = busy || !ready(row);
      select.checked = ready(row) && row.selected !== false;
      select.setAttribute('aria-label', `Select order ${row.orderId || 'on'} page ${row.page}`);
      select.addEventListener('change', () => { row.selected = select.checked; updateApply(); });
      tr.insertCell().append(select);
      for (const value of [row.page, row.orderId || '—', row.tracking || '—', row.current || '—', resultText(row)]) {
        tr.insertCell().textContent = value;
      }
      if (row.current === row.tracking || row.outcome === 'Saved and verified.') tr.className = 'saved';
      else if (row.problem || row.error || row.outcome?.startsWith('Unconfirmed')) tr.className = 'blocked';
    }
    ui.querySelector('.table').hidden = rows.length === 0;
    for (const id of ['file', 'overwrite', 'close', 'back']) get(id).disabled = busy;
    get('recheck').disabled = busy || !rows.some((row) => !row.blocked);
    get('stop').hidden = !applying;
    get('stop').disabled = stop;
    updateApply();
  }

  async function recheckOrders() {
    const candidates = rows.filter((row) => !row.blocked);
    trackingStatus(`Checking ${candidates.length} orders in Manabase…`);
    const results = await readInBatches(candidates, async (row) => {
      const root = await readOrder(row.orderId);
      return findTrackingForm(root, row.orderId)?.current;
    });
    for (const [index, result] of results.entries()) {
      const row = candidates[index];
      row.outcome = '';
      row.current = result.status === 'fulfilled' ? result.value ?? null : null;
      row.problem = result.status === 'rejected' ? result.reason.message
        : row.current === null ? 'Save tracking is unavailable for this order.' : '';
    }
    trackingStatus(`Read ${rows.length} PDF page${rows.length === 1 ? '' : 's'}. Review the matches before saving.`);
  }

  async function loadFile(file) {
    if (!featureEnabled('show-tracking') || !file || busy) return;
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      trackingStatus('Choose a PDF file.', true);
      return;
    }
    busy = true;
    rows = [];
    get('overwrite').checked = false;
    renderRows();
    trackingStatus('Opening the Royal Mail PDF…');
    try {
      pdfReader ??= import(`${PDF_BASE}pdf.min.mjs`).then((pdfjs) => {
        pdfjs.GlobalWorkerOptions.workerSrc = `${PDF_BASE}pdf.worker.min.mjs`;
        return pdfjs;
      }).catch((error) => {
        pdfReader = undefined;
        throw error;
      });
      const pdfjs = await pdfReader;
      const labels = await extractPdf(new Uint8Array(await file.arrayBuffer()), pdfjs,
        (page, total) => trackingStatus(`Reading PDF page ${page} of ${total}…`));
      rows = planLabels(labels);
      await recheckOrders();
    } catch (error) {
      trackingStatus(`Could not read the PDF. ${error.message}`, true);
    } finally {
      busy = false;
      renderRows();
    }
  }

  async function applyBatch(selected) {
    let saved = 0;
    let review = 0;
    for (const [index, row] of selected.entries()) {
      if (stop) break;
      trackingStatus(`Checking order ${index + 1} of ${selected.length} · #${row.orderId}`);
      let target;
      try {
        target = findTrackingForm(await readOrder(row.orderId), row.orderId);
      } catch (error) {
        row.outcome = error.message;
        review += 1;
        continue;
      }
      if (target?.current === row.tracking) {
        row.current = target.current;
        row.outcome = 'Already matches; skipped.';
        continue;
      }
      if (!target || target.current !== row.current) {
        row.outcome = 'Order details changed. Reload orders and recheck.';
        review += 1;
        continue;
      }
      trackingStatus(`Saving tracking for order #${row.orderId}…`);
      let error = '';
      try {
        await saveTracking(target, row.tracking);
      } catch (failure) {
        error = failure.message;
      }
      try {
        const persisted = findTrackingForm(await readOrder(row.orderId), row.orderId);
        row.current = persisted?.current ?? null;
        if (row.current !== row.tracking) error ||= 'The tracking number could not be verified on the order.';
      } catch (failure) {
        error ||= failure.message;
      }
      if (error) {
        row.outcome = `Unconfirmed: ${error} Reload orders and recheck.`;
        review += 1;
        stop = true;
        break;
      }
      const visible = findTrackingForm(document.querySelector('[data-order-detail]') ?? document, row.orderId);
      if (visible?.current === target.current) {
        visible.input.value = row.tracking;
        visible.input.defaultValue = row.tracking;
      }
      row.outcome = 'Saved and verified.';
      saved += 1;
      renderRows();
    }
    trackingStatus(`${saved} saved and verified · ${review} need review.${stop ? ' Batch stopped.' : ''}`, review > 0);
  }

  async function applySelected() {
    if (!featureEnabled('show-tracking') || busy) return;
    const selected = rows.filter((row) => ready(row) && row.selected !== false);
    if (!selected.length) return;
    busy = applying = true;
    stop = false;
    renderRows();
    try {
      if (navigator.locks) {
        await navigator.locks.request('p9-manabase-tracking', { ifAvailable: true }, async (lock) => {
          if (lock) await applyBatch(selected);
          else trackingStatus('A tracking batch is already running in another Manabase tab.', true);
        });
      } else {
        await applyBatch(selected);
      }
    } catch (error) {
      trackingStatus(error.message, true);
    } finally {
      busy = applying = false;
      renderRows();
      syncTrackingMenu();
    }
  }

  function exportStatus(message, failed = false) {
    const notice = get('export-status');
    clearTimeout(exportNoticeTimeout);
    notice.hidden = false;
    notice.textContent = message;
    notice.classList.toggle('error', failed);
    exportNoticeTimeout = setTimeout(() => { notice.hidden = true; }, failed ? 20000 : 9000);
  }

  async function readExportGroup() {
    const managerId = groupId(location.pathname);
    if (managerId) return readPickGroup(document, managerId);

    const id = packingGroupId(location.pathname);
    if (!id) throw new Error('This page is not a Pick Group.');
    const response = await fetch(`/pickstream/manager/${id}`, {
      cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`Could not load the Pick Group (HTTP ${response.status}).`);
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    if (!pickstreamLink(doc, id)) throw new Error('Manabase did not return the expected Pick Group manager page.');
    return readPickGroup(doc, id);
  }

  async function exportGroup() {
    if (!featureEnabled('show-export') || exporting) return;
    const button = exportButton;
    exporting = button.disabled = true;
    button.textContent = 'Exporting…';
    try {
      const group = await readExportGroup();
      const groupOrders = await readGroupOrders(group.id);
      if (group.orders.some((order) => !groupOrders.has(order.orderId))) {
        throw new Error('The Pick Group changed. Reload the page and export again.');
      }
      const results = await readInBatches(group.orders, async (order) => orderToCsvRow(
        await readOrder(order.orderId), { ...order, issues: groupOrders.get(order.orderId).issues },
      ));
      const failed = results.find((result) => result.status === 'rejected');
      if (failed) throw failed.reason;
      const data = results.map((result) => result.value);
      const url = URL.createObjectURL(new Blob([serializeCsv(data)], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      const name = group.name.replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-').slice(0, 80);
      link.download = `manabase-pick-group-${name}-${group.id}.csv`;
      link.href = url;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      const flagged = data.filter((row) => row.issues).map((row) => row.PID);
      const invalid = data.filter((row) => row.validation.length).map((row) => row.PID);
      const messages = [`Exported ${data.length} orders.`];
      if (flagged.length) messages.push(`Review the issues column for ${flagged.join(', ')}.`);
      if (invalid.length) messages.push(`Check missing shipping fields for ${invalid.join(', ')} before importing.`);
      exportStatus(messages.join(' '), flagged.length + invalid.length > 0);
    } catch (error) {
      exportStatus(`Export failed. ${error.message}`, true);
    } finally {
      exporting = button.disabled = false;
      button.textContent = 'Export CSV';
    }
  }

  function syncExportButton() {
    const packingId = packingGroupId(location.pathname);
    const id = packingId || groupId(location.pathname);
    const anchor = id && get('show-export').checked && pickstreamLink(document, id);
    if (!anchor) {
      exportButton?.remove();
      return;
    }
    if (!exportButton) {
      exportButton = createActionButton('Export CSV', 'btn btn-sm');
      exportButton.addEventListener('click', exportGroup);
    }
    if (packingId) {
      if (anchor.previousElementSibling !== exportButton) anchor.before(exportButton);
    } else if (anchor.nextElementSibling !== exportButton) {
      anchor.after(exportButton);
    }
  }

  function createActionButton(label, className = '') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    return button;
  }

  async function loadCollectionGroup(id) {
    const response = await fetch(`/pickstream?group=${id}`, {
      cache: 'no-store', credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) throw new Error(`Could not open the Pick Group (HTTP ${response.status}).`);
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    const pickstream = doc.getElementById('pickstream');
    if (!pickstream?.dataset.bootstrap) throw new Error('Manabase did not return the Pickstream page for this order.');
    const { group } = JSON.parse(pickstream.dataset.bootstrap);
    return { group, csrf: pickstream.dataset.csrf };
  }

  function installCollectionButton() {
    const id = /^\/orders\/(\d{8,15})\/?$/.exec(location.pathname)?.[1];
    if (!id) return;
    const order = document.querySelector('main [data-order-detail]');
    const form = order?.querySelector('form[data-ship-form]');
    const ship = form && [...form.querySelectorAll('button:not([formaction])')].find((button) => button.type === 'submit');
    if (!ship || new URL(form.getAttribute('action'), ORIGIN).href !== `${ORIGIN}/orders/${id}/ship`) return;

    const actions = document.createElement('div');
    actions.className = 'flex flex-wrap items-center gap-2';
    actions.dataset.p9CollectionActions = '';
    // The fieldset keeps Collection disabled during a batch even if Manabase re-enables form buttons.
    const availability = document.createElement('fieldset');
    availability.className = 'm-0 border-0 p-0';
    const collection = createActionButton('Collection', 'btn btn-outline btn-sm');
    availability.append(collection);
    const status = document.createElement('p');
    status.className = 'text-sm';
    status.setAttribute('role', 'status');
    status.hidden = true;

    function showStatus(message, failed = false) {
      status.hidden = false;
      status.classList.toggle('text-error', failed);
      status.textContent = message;
    }

    async function applyCollection() {
      const linkedGroup = Array.from(order.querySelectorAll('a[href]'), (link) => link.origin === ORIGIN && groupId(link.pathname))
        .find(Boolean);
      if (!linkedGroup) {
        showStatus('Add this order to a Pick Group before recording collection.', true);
        return;
      }
      const { added, existing, remaining } = await addCollectionNotes(linkedGroup, id, await loadCollectionGroup(linkedGroup));
      if (remaining) {
        const saved = added + existing;
        showStatus(`Collection recorded on ${saved} of ${saved + remaining} card lines. Click Collection to retry.`, true);
      } else if (added) {
        const skipped = existing ? ` Skipped ${existing} with an existing note.` : '';
        showStatus(`Collection added to ${added} card ${added === 1 ? 'line' : 'lines'}.${skipped}`);
      } else {
        showStatus('All card lines already have a Collection note.');
      }
    }

    collection.addEventListener('click', async () => {
      if (availability.disabled || !featureEnabled('show-collection')) return;
      availability.disabled = true;
      showStatus('Checking Collection notes…');
      try {
        if (navigator.locks) {
          await navigator.locks.request(`p9-manabase-collection-${id}`, { ifAvailable: true }, async (lock) => {
            if (lock) await applyCollection();
            else showStatus('Collection is being recorded in another tab.');
          });
        } else {
          await applyCollection();
        }
      } catch (error) {
        showStatus(error.message, true);
      } finally {
        availability.disabled = false;
      }
    });

    const style = document.createElement('style');
    style.textContent = '[data-p9-collection-actions] > button { width: auto; }';
    document.head.append(style);
    return () => {
      if (featureEnabled('show-collection')) {
        if (!actions.isConnected) {
          ship.before(actions);
          actions.append(ship, availability);
          actions.after(status);
        }
      } else if (actions.isConnected) {
        actions.before(ship);
        actions.remove();
        status.remove();
      }
    };
  }

  function isOrderPacked(id) {
    return localStorage.getItem(PACKED_KEY_PREFIX + id) === 'true';
  }

  async function readPaidOrderRows(paidUrl, signal) {
    const url = new URL(paidUrl);
    url.searchParams.set('per_page', '100');
    url.searchParams.delete(PACKING_FILTER_PARAM);
    const orders = new Map();
    for (let page = 1; ; page += 1) {
      url.searchParams.set('page', String(page));
      const response = await fetch(url, {
        cache: 'no-store', credentials: 'same-origin', redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
      });
      if (!response.ok) throw new Error(`Could not load paid orders (HTTP ${response.status}).`);
      const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
      const table = doc.querySelector('main [data-orders-list] table');
      const body = table?.tBodies[0];
      if (!body) throw new Error('Manabase did not return the order list.');

      let dateHeading;
      for (const row of body.rows) {
        const id = row.dataset.orderId;
        if (row.cells[0]?.tagName === 'TH') dateHeading = row;
        if (/^\d{8,15}$/.test(id ?? '') && text(row.querySelector('[data-order-state]')) === 'Paid' && !orders.has(id)) {
          orders.set(id, { id, row, dateHeading });
        }
      }
      const pager = table.parentElement.nextElementSibling?.querySelector('nav');
      const next = [...(pager?.querySelectorAll('a[href]') ?? [])].find((link) => text(link) === 'Next');
      if (!next) return [...orders.values()];
      if (new URL(next.getAttribute('href'), ORIGIN).searchParams.get('page') !== String(page + 1)) {
        throw new Error('Manabase returned unexpected order pagination.');
      }
    }
  }

  function installOrderPackingFilters() {
    const main = document.querySelector('main');
    const paidLink = [...(main?.querySelectorAll('nav a[href]') ?? [])].find((link) => text(link) === 'Paid');
    const list = main?.querySelector('[data-orders-list]');
    const table = list?.querySelector('table');
    const body = table?.tBodies[0];
    if (!paidLink || !body) return;

    const paidUrl = new URL(paidLink.getAttribute('href'), ORIGIN);
    if (paidUrl.origin !== ORIGIN || paidUrl.pathname !== '/orders' || paidUrl.searchParams.get('status') !== 'paid') return;
    const currentUrl = new URL(location.href);
    const paidStatuses = currentUrl.searchParams.getAll('status').filter(Boolean);
    const requested = currentUrl.searchParams.get(PACKING_FILTER_PARAM);
    const active = paidStatuses.length > 0 && paidStatuses.every((status) => status === 'paid')
      && (requested === 'packed' || requested === 'unpacked');
    const filters = [['unpacked', 'Unpacked'], ['packed', 'Packed']];
    const links = filters.map(([value, label]) => {
      const link = document.createElement('a');
      const url = new URL(paidUrl);
      url.searchParams.set(PACKING_FILTER_PARAM, value);
      url.searchParams.delete('page');
      const selected = active && requested === value;
      link.href = url;
      link.textContent = label;
      link.className = `btn btn-sm ${selected ? 'btn-primary' : 'btn-outline'}`;
      if (selected) link.setAttribute('aria-current', 'page');
      return link;
    });
    paidLink.after(...links);
    const removeLinks = () => links.forEach((link) => link.remove());
    if (!active) return removeLinks;

    const nativePaidClass = paidLink.className;
    const nativePaidCurrent = paidLink.getAttribute('aria-current');
    paidLink.classList.remove('btn-primary');
    paidLink.classList.add('btn-outline');
    paidLink.removeAttribute('aria-current');
    const form = main.querySelector('form[method="get"]');
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = PACKING_FILTER_PARAM;
    field.value = requested;
    form?.append(field);

    const tableContainer = table.parentElement;
    const count = tableContainer.previousElementSibling?.querySelector('p');
    const nativeCount = count?.textContent;
    const nativeRows = [...body.childNodes];
    const nativeFooter = tableContainer.nextElementSibling;
    nativeFooter?.remove();
    const footer = document.createElement('div');
    footer.className = 'flex flex-col gap-3 border-t border-base-300 px-4 py-4 sm:flex-row sm:items-center sm:justify-between';
    tableContainer.after(footer);
    const summary = document.createElement('p');
    summary.className = 'text-sm text-base-content/70';
    summary.setAttribute('role', 'status');
    const pager = document.createElement('nav');
    pager.className = 'join flex-wrap';
    pager.setAttribute('aria-label', 'Order pages');
    const previous = createActionButton('Previous', 'join-item btn btn-sm');
    const next = createActionButton('Next', 'join-item btn btn-sm');
    const pageLabel = document.createElement('span');
    pageLabel.className = 'join-item btn btn-sm btn-active';
    pager.append(previous, pageLabel, next);
    footer.replaceChildren(summary, pager);

    const pageSize = Number(paidUrl.searchParams.get('per_page')) || 25;
    let page = Number.parseInt(currentUrl.searchParams.get('page'), 10) || 1;
    let orders = [];
    let request;
    let refreshTimer;

    function showMessage(message) {
      body.replaceChildren();
      const cell = body.insertRow().insertCell();
      cell.colSpan = table.tHead?.rows[0]?.cells.length ?? 1;
      cell.className = 'px-4 py-8 text-center text-base-content/70';
      cell.textContent = message;
    }

    function renderOrders() {
      const matching = orders.filter(({ id }) => isOrderPacked(id) === (requested === 'packed'));
      const totalPages = Math.max(1, Math.ceil(matching.length / pageSize));
      page = Math.min(totalPages, Math.max(1, page));
      const start = (page - 1) * pageSize;
      const visible = matching.slice(start, start + pageSize);
      if (count) count.textContent = `${matching.length} order${matching.length === 1 ? '' : 's'}`;
      if (visible.length) {
        const rows = [];
        let lastDate;
        for (const { row, dateHeading } of visible) {
          if (dateHeading && text(dateHeading) !== lastDate) {
            lastDate = text(dateHeading);
            rows.push(document.importNode(dateHeading, true));
          }
          rows.push(document.importNode(row, true));
        }
        body.replaceChildren(...rows);
      } else {
        showMessage(`No ${requested} orders match these filters.`);
      }
      summary.textContent = visible.length ? `Showing ${start + 1}–${start + visible.length} of ${matching.length} orders.` : '';
      previous.disabled = page === 1;
      next.disabled = page === totalPages;
      pageLabel.textContent = `${page} / ${totalPages}`;
      pager.hidden = totalPages === 1;

      const url = new URL(location.href);
      if (page === 1) url.searchParams.delete('page');
      else url.searchParams.set('page', String(page));
      if (url.href !== location.href) history.replaceState(history.state, '', url);
    }

    function goToPage(offset) {
      page += offset;
      renderOrders();
      tableContainer.scrollIntoView({ block: 'start' });
    }
    previous.addEventListener('click', () => goToPage(-1));
    next.addEventListener('click', () => goToPage(1));

    async function refreshOrders() {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      if (count) count.textContent = requested === 'packed' ? 'Packed orders' : 'Unpacked orders';
      summary.textContent = '';
      pager.hidden = true;
      list.setAttribute('aria-busy', 'true');
      showMessage(`Loading ${requested} orders…`);
      try {
        const result = await readPaidOrderRows(paidUrl, controller.signal);
        if (controller.signal.aborted) return;
        orders = result;
        renderOrders();
      } catch (error) {
        if (!controller.signal.aborted) showMessage(error.message);
      } finally {
        if (request === controller) {
          list.removeAttribute('aria-busy');
          request = null;
        }
      }
    }

    function scheduleRefresh() {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { if (!document.hidden) void refreshOrders(); }, 150);
    }
    const listeners = new AbortController();
    window.addEventListener('storage', ({ key }) => {
      if (key === null || key.startsWith(PACKED_KEY_PREFIX)) scheduleRefresh();
    }, { signal: listeners.signal });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) scheduleRefresh();
    }, { signal: listeners.signal });
    void refreshOrders();
    return () => {
      listeners.abort();
      clearTimeout(refreshTimer);
      request?.abort();
      request = null;
      list.removeAttribute('aria-busy');
      removeLinks();
      field.remove();
      paidLink.className = nativePaidClass;
      if (nativePaidCurrent === null) paidLink.removeAttribute('aria-current');
      else paidLink.setAttribute('aria-current', nativePaidCurrent);
      body.replaceChildren(...nativeRows);
      if (count) count.textContent = nativeCount;
      footer.remove();
      if (nativeFooter) tableContainer.after(nativeFooter);
      if (location.href !== currentUrl.href) history.replaceState(history.state, '', currentUrl);
    };
  }

  function labelOrderAction(button, label, icon) {
    if (button.textContent === label) return;
    const image = document.createElement('img');
    image.width = image.height = 18;
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.src = PACKING_ICONS[icon];
    if (icon === 'ship') image.dataset.p9ShipIcon = '';
    button.replaceChildren(image, label);
  }

  function installPacking(id) {
    const openPickstream = pickstreamLink(document, id);
    if (!openPickstream) return;
    const packingStyle = document.createElement('style');
    packingStyle.textContent = `
      [data-theme="dark"] [data-p9-ship-icon] { filter: invert(1); }
      [data-p9-issue-count] {
        box-sizing: border-box;
        inline-size: 5.5rem;
        justify-content: center;
        white-space: nowrap;
      }
      [data-p9-order-status] { inline-size: 4.25rem; }
    `;
    document.head.append(packingStyle);
    const orders = [];
    const packed = (order) => isOrderPacked(order.id);
    const paid = (order) => order.row.dataset.shipped !== 'yes' && text(order.state).toLowerCase() === 'paid';
    const canPack = (order) => paid(order) && !packed(order);
    const canUnpack = (order) => paid(order) && packed(order);
    const canShip = (order) => paid(order) && Boolean(findShipmentForm(order.row, order.id));
    const canShipIndividually = (order) => packed(order) && canShip(order);
    const panel = get('packing-dialog');
    let busy = false;
    let issueRead = 0;
    const main = openPickstream.closest('main');
    const counter = main.querySelector('[data-shipped-count]');
    const bulkButtons = [
      { title: 'Pack Orders', setting: 'show-packing-actions', canApply: canPack, apply: (rows) => applyPacking(rows, true) },
      { title: 'Unpack Orders', setting: 'show-packing-actions', canApply: canUnpack, apply: (rows) => applyPacking(rows, false) },
      {
        title: 'Ship Orders', setting: 'show-shipping-actions', canApply: canShip, apply: applyShipment,
        warning: 'Confirming will force the affected orders to be marked as shipped on Cardmarket, even if they are unpacked. This action cannot be undone.',
      },
    ].map((action) => {
      const button = createActionButton(action.title, 'btn btn-sm');
      button.addEventListener('click', () => { void run(() => chooseOrders(action)); });
      return { button, setting: action.setting, canApply: action.canApply };
    });
    openPickstream.before(...bulkButtons.map(({ button }) => button));

    function setPacked(order, value) {
      const key = PACKED_KEY_PREFIX + order.id;
      if (value) localStorage.setItem(key, 'true');
      else localStorage.removeItem(key);
    }

    function render() {
      const showPacking = featureEnabled('show-packing-actions');
      const showShipping = featureEnabled('show-shipping-actions');
      const showSelection = featureEnabled('show-order-selection') && (showPacking || showShipping);
      const showIssues = featureEnabled('show-packing-issues');
      for (const { button, setting, canApply } of bulkButtons) {
        button.hidden = !featureEnabled(setting);
        button.disabled = button.hidden || busy || !orders.some(canApply);
      }
      for (const order of orders) {
        const active = paid(order);
        const isPacked = active && (showPacking || showShipping) && packed(order);
        order.checkbox.hidden = !showSelection;
        order.checkbox.disabled = !showSelection || busy || !active;
        if (!showSelection || !active) order.checkbox.checked = false;
        order.issueBadge.hidden = !showIssues;
        if (order.pickingNotes) order.pickingNotes.hidden = order.pickingNotesInitiallyHidden || (showIssues && order.issueCount > 0);
        order.statusSlot.toggleAttribute('data-p9-order-status', showIssues);
        order.pack.hidden = !showPacking || !active;
        order.ship.hidden = !showShipping || !active;
        if (!order.pack.hidden) labelOrderAction(order.pack, isPacked ? 'Unpack' : 'Pack', isPacked ? 'unpack' : 'pack');
        if (!order.ship.hidden) labelOrderAction(order.ship, 'Ship', 'ship');
        order.pack.disabled = order.pack.hidden || busy;
        order.ship.disabled = order.ship.hidden || busy || !canShipIndividually(order);
        order.packedBadge.classList.toggle('hidden', !isPacked);
        order.state.classList.toggle('hidden', isPacked);
      }
    }

    function prompt(title, description, choices, warning = '') {
      get('packing-title').textContent = title;
      get('packing-description').textContent = description;
      const warningBox = get('packing-warning');
      warningBox.textContent = warning;
      warningBox.hidden = !warning;
      get('packing-choices').replaceChildren(...choices.map(({ label, action, disabled = false }, index) => {
        const button = createActionButton(label, index === choices.length - 1 ? 'primary' : '');
        button.disabled = disabled;
        button.addEventListener('click', () => {
          panel.close();
          void run(action);
        });
        return button;
      }));
      panel.showModal();
    }

    async function run(action) {
      if (busy) return;
      busy = true;
      render();
      try {
        if (navigator.locks) {
          await navigator.locks.request('p9-manabase-packing', { ifAvailable: true }, async (lock) => {
            if (lock) await action();
            else exportStatus('A packing or shipping action is running in another Manabase tab.', true);
          });
        } else {
          await action();
        }
      } catch (error) {
        exportStatus(error.message, true);
      } finally {
        busy = false;
        render();
      }
    }

    function candidates(rows, group, canApply, noIssues = false) {
      return rows.filter((order) => {
        const current = group.get(order.id);
        return current?.paid && canApply(order) && (!noIssues || !current.issues.length);
      });
    }

    async function readPackingOrders() {
      const request = ++issueRead;
      let group;
      try {
        group = await readGroupOrders(id);
        return group;
      } finally {
        if (request === issueRead && featureEnabled('show-packing-issues')) {
          for (const order of orders) {
            const { id: orderId, issueBadge } = order;
            const count = group?.get(orderId)?.issues.length;
            order.issueCount = count;
            const hasIssues = count > 0;
            issueBadge.classList.toggle('badge-error', hasIssues);
            issueBadge.classList.toggle('badge-neutral', !hasIssues);
            issueBadge.textContent = count === undefined ? 'Unknown' : 'No Issue';
            if (hasIssues) issueBadge.textContent = `Issue: ${count}`;
            issueBadge.title = count === undefined ? 'Picking issues could not be verified.' : '';
          }
          render();
        }
      }
    }

    function updateShipped(order, state) {
      const arrived = state === 'arrived' || state === 'received';
      setPacked(order, false);
      order.row.dataset.shipped = 'yes';
      order.row.open = false;
      order.state.textContent = arrived ? 'Arrived' : 'Shipped';
      order.state.classList.toggle('badge-success', arrived);
      for (const color of ['border-blue-700', 'bg-blue-700', 'text-white']) {
        order.state.classList.toggle(color, !arrived);
      }
      const form = order.row.querySelector('form[data-ship-form]');
      for (const input of form?.elements ?? []) input.disabled = true;
      const status = form?.querySelector('[data-ship-status]');
      if (status) status.textContent = 'Confirmed on Cardmarket.';
      if (counter) counter.textContent = String(orders.filter((entry) => entry.row.dataset.shipped === 'yes').length);
    }

    function applyPacking(rows, value) {
      if (!rows.length) {
        exportStatus(value ? 'No matching paid orders to pack.' : 'No matching packed orders to unpack.');
        return;
      }
      rows.forEach((order) => setPacked(order, value));
      exportStatus(`Marked ${rows.length} order${rows.length === 1 ? '' : 's'} ${value ? 'packed' : 'unpacked'} in this browser.`);
    }

    async function applyShipment(rows) {
      if (!rows.length) {
        exportStatus('No matching orders are ready to ship.');
        return;
      }

      let sent = 0;
      const skipped = [];
      for (const [index, order] of rows.entries()) {
        exportStatus(`Confirming shipment ${index + 1} of ${rows.length} for #${order.id}…`);
        try {
          const result = await shipOrder(order.id, readOrder);
          if (result.state) updateShipped(order, result.state);
          if (result.changed) sent += 1;
          else skipped.push(`#${order.id} ${result.reason || 'was already shipped.'}`);
        } catch (error) {
          const remaining = rows.length - index - 1;
          exportStatus(`${sent} shipped, ${skipped.length} skipped, ${remaining} awaiting action. ${error.message}`, true);
          return;
        }
      }
      exportStatus(`${sent} shipment${sent === 1 ? '' : 's'} confirmed on Cardmarket. ${skipped.join(' ')}`.trim(), skipped.length > 0);
    }

    async function chooseOrders({ title, setting, canApply, apply, warning }) {
      if (!featureEnabled(setting)) return;
      const current = await readPackingOrders();
      if (!featureEnabled(setting)) return;
      const matched = candidates(orders, current, canApply);
      if (!matched.length) return apply(matched);
      const hasIssues = [...current.values()].some((order) => order.issues.length);
      const hasSelection = featureEnabled('show-order-selection') && orders.some((order) => order.checkbox.checked);
      const applyTo = async (rows, noIssues = false) => {
        const latest = await readPackingOrders();
        if (featureEnabled(setting)) return apply(candidates(rows, latest, canApply, noIssues));
      };
      if (!hasIssues && !hasSelection) {
        if (!warning) return apply(matched);
        prompt(title, `Confirm shipment for ${matched.length} eligible order${matched.length === 1 ? '' : 's'}.`, [
          { label: title, action: () => applyTo(matched, true) },
        ], warning);
        return;
      }

      const choices = [{ label: 'All Orders', action: () => applyTo(matched) }];
      const counts = [`${matched.length} eligible`];
      if (hasIssues) {
        const clean = matched.filter((order) => !current.get(order.id).issues.length).length;
        counts.push(`${clean} without picking issues`);
        choices.push({ label: 'No-issue Orders', action: () => applyTo(matched, true) });
      }
      if (hasSelection) {
        const selected = matched.filter((order) => order.checkbox.checked);
        counts.push(`${selected.length} selected and eligible`);
        choices.push({ label: 'Selected', action: () => applyTo(selected), disabled: !selected.length });
      }
      prompt(title, `Apply to which orders? ${counts.join(', ')}.`, choices, warning);
    }

    for (const row of main.querySelectorAll('[data-pack-order]')) {
      const summary = row.querySelector('summary');
      const state = summary?.querySelector('[data-order-state]');
      const paths = [...row.querySelectorAll('a[href^="/orders/"]')].map((link) => link.getAttribute('href'));
      const orderId = paths.map((path) => /^\/orders\/(\d{8,15})\/?$/.exec(path)?.[1]).find(Boolean);
      if (!state || !orderId) continue;
      const pickingNotes = [...summary.querySelectorAll(':scope > span.badge')]
        .find((badge) => text(badge).toLowerCase() === 'picking notes');

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'checkbox checkbox-sm shrink-0';
      checkbox.setAttribute('aria-label', `Select order #${orderId}`);
      checkbox.addEventListener('click', (event) => event.stopPropagation());
      summary.prepend(checkbox);

      const pack = createActionButton('', 'btn btn-xs');
      const ship = createActionButton('', 'btn btn-xs');
      const controls = document.createElement('span');
      controls.className = 'ml-auto inline-flex flex-wrap items-center justify-end gap-2';
      const badges = document.createElement('span');
      badges.className = 'inline-flex shrink-0 items-center gap-3';
      const issueBadge = document.createElement('span');
      issueBadge.className = 'badge badge-sm badge-soft badge-neutral shrink-0';
      issueBadge.dataset.p9IssueCount = '';
      issueBadge.textContent = 'Checking…';
      const packedBadge = document.createElement('span');
      packedBadge.className = 'badge badge-sm badge-soft badge-warning hidden';
      packedBadge.textContent = 'Packed';
      packedBadge.title = 'Saved in this browser';
      const statusSlot = document.createElement('span');
      statusSlot.className = 'inline-flex shrink-0 justify-end';
      badges.append(issueBadge, statusSlot);
      controls.append(pack, ship, badges);
      state.before(controls);
      statusSlot.append(packedBadge, state);
      const order = {
        id: orderId, row, state, checkbox, pack, ship, packedBadge, issueBadge, statusSlot,
        pickingNotes, pickingNotesInitiallyHidden: pickingNotes?.hidden ?? false,
      };
      orders.push(order);
      pack.addEventListener('click', (event) => {
        event.preventDefault();
        void run(() => {
          if (featureEnabled('show-packing-actions') && paid(order)) setPacked(order, !packed(order));
        });
      });
      ship.addEventListener('click', (event) => {
        event.preventDefault();
        if (!featureEnabled('show-shipping-actions') || busy || !canShipIndividually(order)) return;
        prompt(`Ship order #${order.id}`, 'This updates Cardmarket and cannot be undone.', [
          {
            label: 'Ship',
            action: () => {
              if (featureEnabled('show-shipping-actions') && canShipIndividually(order)) return applyShipment([order]);
            },
          },
        ]);
      });
    }
    get('packing-cancel').addEventListener('click', () => panel.close());
    new MutationObserver(render).observe(main, { subtree: true, attributes: true, attributeFilter: ['data-shipped', 'data-sending'] });
    window.addEventListener('storage', (event) => {
      if (event.key?.startsWith(PACKED_KEY_PREFIX)) render();
    });
    render();
    const refreshIssueBadges = () => {
      if (orders.length && featureEnabled('show-packing-issues')) void readPackingOrders().catch(() => {});
    };
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshIssueBadges();
    });
    refreshIssueBadges();
    return (setting) => {
      if (setting === 'show-packing-issues') refreshIssueBadges();
      else if (panel.open) panel.close();
      render();
    };
  }

  function installPricing() {
    const root = document.querySelector('#lister, #stock-manager');
    const menu = get('menu-pricing');
    if (!root) return () => { menu.hidden = true; };
    const listing = root.id === 'lister';
    const anchor = root.querySelector(listing ? '#ls-open-settings' : '#stock-export');
    const openButton = document.createElement('button');
    openButton.type = 'button';
    openButton.className = 'btn btn-sm btn-outline';
    openButton.id = 'p9-pricing-open';
    openButton.textContent = 'P9 Pricing';
    anchor?.before(openButton);

    const panel = document.createElement('dialog');
    panel.id = 'pricing';
    panel.lang = 'zh-CN';
    panel.setAttribute('aria-labelledby', 'price-heading');
    panel.innerHTML = `
      <style>
        #pricing {
          width:min(1200px,96vw);height:min(820px,94dvh);max-height:94dvh;max-width:96vw;
          padding:0;overflow:hidden;font-size:14px;line-height:1.5;--line:color-mix(in srgb,var(--p9-text) 15%,var(--p9-surface));
          --soft:color-mix(in srgb,var(--p9-text) 4%,var(--p9-surface));
          --dim:color-mix(in srgb,var(--p9-text) 70%,var(--p9-surface));
          --tint:color-mix(in srgb,var(--p9-accent) 13%,var(--p9-surface));
          --up:color-mix(in srgb,#16a778 74%,var(--p9-text));--down:color-mix(in srgb,#d75932 76%,var(--p9-text))
        }
        #pricing[open]{display:flex;flex-direction:column}
        #pricing header,#pricing footer,#pricing .p-toolbar,#pricing .p-actions,#pricing nav{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
        #pricing header,#pricing footer{padding:14px 22px;justify-content:space-between}
        #pricing header{padding-bottom:4px}
        #pricing h2{font-size:21px;letter-spacing:-.4px}
        #pricing h3{font-size:16px;margin:0 0 10px}
        #pricing p{margin:0}
        #pricing a{color:inherit;text-decoration:underline;text-underline-offset:3px}
        #pricing .p-hint,#pricing small{font-size:12px;color:var(--dim);margin:0;overflow-wrap:anywhere}
        #pricing #price-context{font-size:13px;color:var(--dim);flex:1;overflow-wrap:anywhere}
        #pricing button{font-weight:550;padding:7px 13px;line-height:1.45;border-color:var(--line)}
        #pricing button.primary{border-color:var(--p9-accent)}
        #pricing button.p-quiet{background:transparent;border-color:transparent}
        #pricing button.p-quiet:hover{background:var(--soft)}
        #pricing .p-danger{color:var(--down)}
        #pricing #price-close{font-size:21px;padding:2px 10px}
        #pricing nav{padding:0 20px;gap:20px;border-bottom:1px solid var(--line)}
        #pricing nav button{color:var(--dim);padding:11px 3px;border:0;border-bottom:3px solid transparent;border-radius:0;background:none}
        #pricing nav button[aria-pressed=true]{border-color:var(--p9-accent);color:var(--p9-text);font-weight:700}
        #pricing #price-main{min-height:0;min-width:0;overflow:auto;padding:18px 22px;flex:1;border:0;margin:0}
        #pricing footer{border-top:1px solid var(--line);background:var(--soft)}
        #pricing #price-status{flex:1;min-width:155px;overflow-wrap:anywhere;font-size:13px;max-height:78px;overflow:auto}
        #pricing .p-spread{justify-content:space-between}
        #pricing .p-layout{display:grid;grid-template-columns:minmax(210px,26%) minmax(0,1fr);grid-template-rows:minmax(0,1fr);height:100%;gap:24px}
        #pricing .p-side{display:flex;flex-direction:column;min-height:0;gap:8px}
        #pricing .p-library{display:flex;flex-direction:column;gap:5px;overflow:auto}
        #pricing .p-library button[hidden],#pricing .p-choices [hidden]{display:none}
        #pricing .p-edit{overflow:auto;min-width:0;padding:0 4px 4px}
        #pricing .p-formula{background:var(--tint);border-radius:6px;padding:10px 12px;gap:7px;overflow-wrap:anywhere}
        #pricing .p-formula button,#pricing .p-formula span{font-size:13px;padding:4px 8px;white-space:normal;max-width:100%}
        #pricing .p-formula span{background:var(--p9-surface);border-radius:4px}
        #pricing .p-library button{background:transparent;border:1px solid transparent;white-space:normal;text-align:left;padding:11px 13px;overflow-wrap:anywhere}
        #pricing .p-library button:hover{background:var(--soft)}
        #pricing .p-library button[aria-pressed=true]{background:var(--tint);border-color:color-mix(in srgb,var(--p9-accent) 65%,var(--line))}
        #pricing .p-library small{display:block;font-weight:400;margin-top:3px}
        #pricing .p-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(190px,100%),1fr));gap:13px 16px}
        #pricing label{font-size:13px;overflow-wrap:anywhere}
        #pricing .p-field{display:flex;align-items:stretch;flex-direction:column;gap:5px;min-width:0;color:var(--dim)}
        #pricing .p-section{display:grid;gap:12px;min-width:0;margin-top:17px;padding-top:17px;border-top:1px solid var(--line)}
        #pricing input:not([type=checkbox]),#pricing select,#pricing textarea{
          font:inherit;color:var(--p9-text);background:var(--p9-surface);padding:8px 10px;min-width:0;max-width:100%;
          border:1px solid var(--line);border-radius:var(--p9-control-radius);font-variant-numeric:tabular-nums
        }
        #pricing textarea{resize:vertical;min-height:90px}
        #pricing :focus-visible{outline:2px solid var(--p9-accent);outline-offset:1px}
        #pricing .p-choices{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px;max-height:218px;overflow:auto;padding:3px}
        #pricing details>summary{cursor:pointer;font-size:13px;overflow-wrap:anywhere}
        #pricing details[open]>summary{margin-bottom:8px}
        #pricing .p-note{background:var(--soft);padding:10px 13px;border-radius:6px;font-size:13px;overflow-wrap:anywhere}
        #pricing .p-warning{background:var(--tint);border-left:3px solid var(--p9-accent);padding:9px 13px;font-size:13px}
        #pricing .p-floor-layout{display:grid;grid-template-columns:1.4fr 1fr;gap:24px}
        #pricing .p-floors td{padding:5px}
        #pricing .p-floors input{width:100%}
        #pricing .p-floors td:last-child{min-width:42px;width:42px}
        #pricing .p-floors tr:first-child td{background:var(--tint)}
        #pricing .p-floors button{padding:3px 8px}
        #pricing .p-floors th{position:static}
        #pricing .p-conditions{grid-template-columns:repeat(auto-fit,minmax(78px,1fr))}
        #pricing .p-results{border:1px solid var(--line);border-radius:6px;overflow:auto;min-height:170px;flex:1}
        #pricing .p-results table{min-width:745px}
        #pricing .p-results th{z-index:1;box-shadow:0 1px var(--line)}
        #pricing .p-results tr:hover td{background:var(--soft)}
        #pricing .p-results td{vertical-align:top;font-variant-numeric:tabular-nums;padding:10px 8px}
        #pricing .p-results td:nth-child(2){min-width:175px;max-width:305px;white-space:normal;overflow-wrap:anywhere}
        #pricing .p-results td:last-child{width:39%;min-width:215px;overflow-wrap:anywhere}
        #pricing .p-results td small{display:block;margin-top:3px}
        #pricing .p-results td input{margin:2px 3px}
        #pricing .p-results .p-calc{border-left:2px solid var(--line);padding-left:10px;margin:8px 0}
        #pricing .p-results .p-calc strong{display:block;font-weight:600}
        #pricing .p-results .p-up{color:var(--up)}
        #pricing .p-results .p-down{color:var(--down)}
        #pricing .p-preview{display:flex;flex-direction:column;height:100%;min-height:370px;gap:12px}
        #pricing .p-preview .p-grid{grid-template-columns:repeat(auto-fit,minmax(170px,1fr))}
        #pricing .p-summary{min-width:120px;flex:1;font-size:13px;overflow-wrap:anywhere}
        #pricing .p-preview .p-search{max-width:190px!important}
        #pricing .p-empty{display:grid;place-content:center;min-height:170px;padding:18px;text-align:center}
        #pricing progress{width:100%;height:6px;accent-color:var(--p9-accent);border:0;display:block}
        @media(max-width:780px){
          #pricing header,#pricing footer,#pricing #price-main{padding:11px 13px}
          #pricing .p-layout,#pricing .p-floor-layout{grid-template-columns:minmax(0,1fr);gap:16px}
          #pricing .p-layout{height:auto;grid-template-rows:auto auto}
          #pricing .p-edit{overflow:visible;padding:0}
          #pricing nav{gap:13px;padding:0 13px}
          #pricing nav button{padding:7px 0;font-size:13px}
          #pricing .p-library{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));max-height:175px;overflow:auto}
          #pricing .p-preview{height:auto;min-height:100%}
          #pricing .p-results{flex:none;max-height:51dvh}
          #pricing .p-results table,#pricing .p-results tbody,#pricing .p-results thead{display:block;min-width:0}
          #pricing .p-results thead{position:sticky;top:0;z-index:1;background:var(--p9-subtle-surface)}
          #pricing .p-results thead tr{display:block}
          #pricing .p-results th{display:none}
          #pricing .p-results th:first-child{display:flex;gap:9px;align-items:center;padding:8px 10px}
          #pricing .p-results th:first-child::after{content:"勾选筛选结果中的全部可选行";font-weight:500;font-size:12px}
          #pricing .p-results tbody tr{
            display:grid;grid-template-columns:22px minmax(0,1fr) minmax(0,1fr);
            gap:6px 9px;padding:12px 10px;border-bottom:1px solid var(--line)
          }
          #pricing .p-results tbody tr:last-child{border-bottom:0}
          #pricing .p-results td{min-width:0;padding:0;border:0;white-space:normal;overflow-wrap:anywhere}
          #pricing .p-results td:first-child{grid-row:1/5}
          #pricing .p-results td:nth-child(2),#pricing .p-results td:nth-child(3),#pricing .p-results td:last-child{
            grid-column:2/-1;min-width:0;max-width:none;width:auto
          }
          #pricing .p-results td:nth-child(3) small{display:inline;margin-left:8px}
          #pricing .p-results td:nth-child(4)::before,#pricing .p-results td:nth-child(5)::before{
            display:block;color:var(--dim);font-size:12px
          }
          #pricing .p-results td:nth-child(4)::before{content:"原价"}
          #pricing .p-results td:nth-child(5)::before{content:"建议价"}
          #pricing .p-floors{table-layout:fixed}
          #pricing .p-floors th{font-size:12px;padding:6px 4px;white-space:normal}
          #pricing .p-floors th:first-child{width:39%}
          #pricing .p-floors th:last-child{width:31px}
          #pricing .p-floors td{padding:4px 3px;font-size:12px}
          #pricing .p-floors input:not([type=checkbox]){padding:8px 5px}
          #pricing .p-section,#pricing .p-choices{grid-template-columns:minmax(0,1fr)}
          #pricing .p-preview .p-grid{grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px}
          #pricing #price-context{font-size:12px}
          #pricing .p-actions{gap:5px}
          #pricing button{font-size:13px;padding:6px 9px}
        }
        @media(max-width:470px){
          #pricing .p-preview .p-grid{grid-template-columns:repeat(2,minmax(0,1fr))}
          #pricing .p-preview .p-grid .p-field:nth-child(2){grid-column:1/-1;grid-row:2}
          #pricing nav{gap:7px 12px}
          #pricing nav button{font-size:12px}
          #pricing .p-preview .p-search{width:45%}
        }
      </style>
      <header>
        <h2 id="price-heading">P9 Pricing</h2><span id="price-context"></span>
        <button id="price-close" type="button" class="p-quiet" aria-label="关闭定价">×</button>
      </header>
      <nav aria-label="定价设置">
        <button type="button" data-tab="preview">批量定价</button>
        <button type="button" data-tab="rules">定价策略</button>
        <button type="button" data-tab="competitors">竞争对手</button>
        <button type="button" data-tab="floors">最低价</button>
        <button type="button" data-tab="files">导入导出</button>
      </nav>
      <fieldset id="price-main"></fieldset>
      <footer><div role="status" aria-live="polite" id="price-status"></div><div id="price-actions" class="p-actions"></div></footer>`;
    ui.append(panel);
    const main = get('price-main'), actions = get('price-actions'), notice = get('price-status');
    const nav = [...panel.querySelectorAll('nav button')];
    const contextLabel = get('price-context');
    const chosen = {}, librarySearch = {};
    let api, meta, batch, scope, config, key, revision, savedConfig, dirty, view;
    let entries, priceFile, phase, busyMode, controller, stopAfter, changedRows;
    let search = '', filter = 'all';
    const pageSize = 60;
    let tablePage = 0;
    const visibleRows = new Map();
    const cache = new Map();
    const money = cents => cents == null ? '—' : `${config.currency === 'GBP' ? '£' : '€'}${(cents / 100).toFixed(2)}`;
    const stockLive = () => stockAccess(root).live;
    const getSettings = () => useGmStorage ? GM_getValue(key, '') : localStorage.getItem(key) || '';
    const validate = data => validatePricing(data, api.game, meta.currency, meta.strategy_countries);
    const loadProfile = data => pricingProfile(data, api.game, meta.currency, meta.strategy_countries);

    function node(tag, className = '', ...children) {
      const el = document.createElement(tag);
      if (className) el.className = className;
      el.append(...children.filter(child => child != null));
      return el;
    }

    function status(message = '', failed = false) {
      notice.classList.toggle('p-danger', failed);
      notice.textContent = message;
    }

    function button(label, run, className = '') {
      const el = node('button', className, label);
      el.type = 'button';
      el.addEventListener('click', async () => {
        try { await run(); } catch (error) { status(error.message, true); }
      });
      return el;
    }

    function field(label, input) {
      input.setAttribute('aria-label', label);
      return node('label', 'p-field', label, input);
    }

    function select(label, choices, current, update) {
      const el = node('select');
      for (const [value, name] of choices) el.append(new Option(name, value));
      el.value = String(current);
      el.addEventListener('change', () => update(el.value));
      return field(label, el);
    }

    function check(label, initial, update) {
      const box = node('input');
      box.type = 'checkbox';
      box.checked = initial;
      box.addEventListener('change', () => update(box.checked));
      return node('label', '', box, label);
    }

    function edit(label, target, property, opts = {}) {
      const input = node(opts.multiline ? 'textarea' : 'input');
      if (opts.numeric) {
        input.type = 'number';
        input.step = opts.step || '1';
        if (opts.min != null) input.min = opts.min;
        if (opts.max != null) input.max = opts.max;
      }
      input.value = target[property] ?? '';
      input.placeholder = opts.placeholder || '';
      if (!opts.multiline && !opts.numeric) input.maxLength = 100;
      input.addEventListener('input', () => {
        target[property] = opts.integer ? input.valueAsNumber : input.value;
        markDirty();
        opts.onInput?.();
      });
      return field(label, input);
    }

    function numeric(label, target, property, min, max, step = '1') {
      return edit(label, target, property, { numeric: true, min, max, step, integer: step === '1' });
    }

    function change(target, property, value, redraw = true) {
      target[property] = value;
      markDirty();
      if (redraw) render();
    }

    function markDirty() {
      if (dirty) return;
      dirty = true;
      clearResults();
      status('设置有改动，保存后重新预览。');
      footer();
    }

    function saveConfig() {
      if (!dirty) return;
      validate(config);
      if (getSettings() !== revision) throw new Error('其他标签已修改设置，请先导出本次改动，再重新打开定价。');
      const raw = JSON.stringify(config);
      if (useGmStorage) GM_setValue(key, raw);
      else localStorage.setItem(key, raw);
      if (getSettings() !== raw) throw new Error('浏览器无法保存设置，请检查存储权限。');
      revision = raw;
      savedConfig = structuredClone(config);
      dirty = false;
      status('已保存当前游戏的定价设置。');
      render();
    }

    function clearResults() {
      phase = 'choose';
      filter = 'all';
      for (const entry of entries) {
        if (entry.saved || entry.failure) {
          entry.blocked = entry.failure || '已保存，请重新读取最新价格';
          entry.selected = false;
          continue;
        }
        if (entry.result || entry.pending) entry.selected = true;
        entry.result = null;
        entry.plan = null;
        entry.pending = false;
        // A changed rate must invalidate previously converted guides too.
        entry.item = pricingItem(entry.raw, meta, listing ? 'draft' : 'stock');
      }
    }

    function ruleLabel(rule) {
      if (rule.source === 'compare') {
        const method = rule.operation === 'percentile' ? `P${rule.percentile}` : PRICE_MODES[rule.operation];
        return `${method} · ${rule.inputs.length} 个输入`;
      }
      if (rule.source === 'guide') return `CM ${GUIDE_LABELS[rule.indicator]} × ${rule.percent}%`;
      const profile = config.competitors.find(p => p.id === rule.profile);
      const rank = { rank: `#${rule.position}`, percentile: `P${rule.position}`, ptPercentile: `PT P${rule.position}`,
        cheapestMean: `前 ${rule.position}% 均价` };
      return `${profile?.name || '选择卖家组'} · ${rank[rule.selection]}`;
    }

    function inputName(id) {
      return id.startsWith('cm:') ? `CM ${GUIDE_LABELS[id.slice(3)]}` : config.rules.find(r => r.id === id)?.name || '未选择';
    }

    function library() {
      const rules = view === 'rules';
      const label = rules ? '策略' : '卖家组';
      const list = config[view];
      const active = list.find(item => item.id === chosen[view]) || (rules && list.find(r => r.id === config.active)) || list[0];
      const sidebar = node('div', 'p-library');
      const editor = node('div', 'p-edit');
      editor.dataset.entry = `${view}/${active.id}`;
      const searchList = node('input');
      searchList.type = 'search';
      searchList.placeholder = `搜索 ${list.length} 个${label}`;
      searchList.setAttribute('aria-label', `搜索${label}`);
      searchList.value = librarySearch[view] || '';
      const empty = node('small', '', '没有匹配项');
      function narrow() {
        librarySearch[view] = searchList.value;
        const q = normalName(searchList.value);
        let matches = 0;
        for (const card of sidebar.querySelectorAll('button[aria-pressed]')) {
          card.hidden = !normalName(card.firstElementChild.textContent).includes(q);
          if (!card.hidden) matches++;
        }
        empty.hidden = !!matches;
      }
      searchList.addEventListener('input', narrow);
      const id = () => crypto.randomUUID();
      function add(copy) {
        const prefix = copy ? `${active.name.slice(0, 80)} 副本` : `新${label}`;
        let name = prefix, counter = 1;
        while (list.some(entry => normalName(entry.name) === normalName(name))) name = `${prefix} ${++counter}`;
        const entry = copy ? { ...structuredClone(active), id: id(), name }
          : rules ? newPriceRule(id(), name, 'offers', config.competitors[0].id) : newCompetitor(id(), name);
        list.push(entry);
        librarySearch[view] = '';
        chosen[view] = entry.id;
        markDirty();
        render();
        main.querySelector('[aria-label="名称"]')?.select();
      }
      function remove() {
        const users = config.rules.filter(r => rules ? r.source === 'compare' && r.inputs.includes(active.id) :
          r.source === 'offers' && r.profile === active.id);
        if (users.length) throw new Error(`请先从 ${users.map(r => r.name).join('、')} 中移除此引用。`);
        if (list.length <= 1) throw new Error(`至少保留一个${label}。`);
        if (!window.confirm(`删除${label}「${active.name}」？`)) return;
        list.splice(list.indexOf(active), 1);
        if (rules) {
          if (config.active === active.id) config.active = list[0].id;
          if (config.foilRule === active.id) config.foilRule = '';
        }
        chosen[view] = list[0].id;
        librarySearch[view] = '';
        markDirty();
        render();
      }
      sidebar.append(button(`＋ 新建${label}`, () => add(false)));
      let activeTitle;
      for (const entry of list) {
        const card = button('', () => { chosen[view] = entry.id; render(); });
        const title = node('span', '', entry.name);
        if (active === entry) activeTitle = title;
        const subtitle = rules ? ruleLabel(entry) :
          `${entry.countries.join(', ') || '全部国家'} · ${SELLER_TYPES[entry.type]} · ${entry.minSales}+`;
        card.append(title, node('small', '', subtitle));
        card.setAttribute('aria-pressed', String(active === entry));
        sidebar.append(card);
      }
      const titleField = edit('名称', active, 'name', { onInput: () => { activeTitle.textContent = active.name || '未命名'; } });
      editor.append(node('div', 'p-toolbar p-spread', node('h3', '', rules ? '编辑策略' : '编辑卖家组'),
        node('div', 'p-actions', button('复制', () => add(true)), button('删除', remove, 'p-quiet p-danger'))));
      if (rules) ruleEditor(active, editor, titleField);
      else profileEditor(active, editor, titleField);
      main.append(node('div', 'p-layout', node('div', 'p-side', searchList, sidebar, empty), editor));
      narrow();
      const selected = activeTitle.parentElement;
      if (!selected.hidden) {
        const bottom = selected.getBoundingClientRect().bottom - sidebar.getBoundingClientRect().bottom;
        if (bottom > 0) sidebar.scrollTop = bottom + 4;
      }
    }

    function profileEditor(profile, editor, titleField) {
      editor.append(node('div', 'p-grid', titleField,
        select('卖家类型', Object.entries(SELLER_TYPES), profile.type, value => change(profile, 'type', value)),
        select('最低信誉', REPUTATIONS.map((name, n) => [n, name]), profile.reputation, v => change(profile, 'reputation', Number(v))),
        numeric('最低成交单数', profile, 'minSales', 0, 100000000),
        numeric('每条挂单至少有几张', profile, 'minQuantity', 1, 1000000)));
      const countryNames = Object.entries(meta.strategy_countries).sort((a, b) => a[1].localeCompare(b[1]));
      const summary = node('summary');
      const countries = node('div', 'p-choices');
      function refresh() {
        summary.textContent = `卖家国家 · ${profile.countries.map(c => meta.strategy_countries[c] || c).join('、') || '所有国家'}`;
        countries.replaceChildren(...countryNames.map(([code, name]) => check(`${code} · ${name}`, profile.countries.includes(code), on => {
          profile.countries = on ? [...profile.countries, code] : profile.countries.filter(c => c !== code);
          markDirty();
          refresh();
        })));
      }
      refresh();
      const changeCountries = codes => { profile.countries = codes; markDirty(); refresh(); };
      editor.append(node('div', 'p-section',
        node('details', 'p-note', summary,
          node('div', 'p-actions', button('仅英国', () => changeCountries(['GB'])), button('所有国家', () => changeCountries([]))),
          countries),
        node('div', 'p-actions',
          check('仅相同品相', profile.exactCondition, v => change(profile, 'exactCondition', v, false)),
          check('每个卖家只取最低一条', profile.onePerSeller, v => change(profile, 'onePerSeller', v, false))),
        node('small', '', '默认匹配相同语言、相同闪卡属性、品相相同或更好。选多个国家时会逐国查询并合并报价。')));
      const count = node('small');
      const updateCount = () => { count.textContent = `已排除 ${sellerList(profile.blacklist).length} 个卖家 · 忽略大小写，按完整用户名匹配。`; };
      updateCount();
      editor.append(node('div', 'p-section', edit('本组黑名单', profile, 'blacklist', {
        multiline: true, placeholder: '输入 Cardmarket 用户名，用逗号或换行分隔', onInput: updateCount,
      }), count), node('div', 'p-section',
        edit('本店 Cardmarket 用户名（所有组共用）', config, 'ownSeller', { placeholder: 'Cardmarket 分页时必填' }),
        node('small', '', '排除自己店铺的挂单。只填公开用户名，不要填写密码或 API 密钥。')));
    }

    function ruleEditor(rule, editor, titleField) {
      const source = select('参考来源', [['offers', '竞争对手报价'], ['guide', 'Cardmarket 价格指南'], ['compare', '组合多个策略或 CM 参考价']],
        rule.source, value => {
          if (value === 'offers' && !config.competitors.some(p => p.id === rule.profile)) rule.profile = config.competitors[0].id;
          if (value === 'compare') {
            const refs = Array.isArray(rule.inputs) ? rule.inputs : [];
            rule.inputs = refs.filter(id => typeof id === 'string' && (id.startsWith('cm:') || config.rules.some(r => r.id === id)));
            if (!Object.hasOwn(PRICE_MODES, rule.operation)) rule.operation = 'max';
            if (!Number.isInteger(rule.percentile)) rule.percentile = 50;
            if (typeof rule.requireAll !== 'boolean') rule.requireAll = true;
          }
          change(rule, 'source', value);
        });
      editor.append(node('div', 'p-grid', titleField, source));
      const reference = node('div', 'p-section');
      if (rule.source === 'offers') {
        const rank = rule.selection === 'rank';
        reference.append(node('div', 'p-grid',
          select('竞争对手组', config.competitors.map(p => [p.id, p.name]), rule.profile, v => change(rule, 'profile', v)),
          select('如何选报价', Object.entries(OFFER_MODES), rule.selection, v => {
            if (v !== 'rank') rule.position = Math.min(100, rule.position);
            if (!['percentile', 'ptPercentile'].includes(v)) rule.position = Math.max(1, rule.position);
            change(rule, 'selection', v);
          }),
          numeric(rank ? '第 N 低价' : '取价位置（%）', rule, 'position',
            ['percentile', 'ptPercentile'].includes(rule.selection) ? 0 : 1, rank ? 100000 : 100),
          numeric('至少匹配几条报价', rule, 'minMatches', 1, 100000),
          numeric('至少几家不同卖家', rule, 'minSellers', 1, 100000)),
        node('div', 'p-actions',
          check('严格匹配语言', rule.strictLanguage !== false, on => change(rule, 'strictLanguage', on, false)),
          check('NM 也接受 EX', !!rule.nmMatchesEx, on => change(rule, 'nmMatchesEx', on, false))),
        node('small', '', '取消严格语言后会合并同语言与英文挂单。卖家组的「仅相同品相」优先于 NM 也接受 EX。'),
        node('p', 'p-note', rank ? '从低价数起。第 N 条超出完整报价时取最后一条，仍须满足最低样本数。' :
          rule.selection === 'ptPercentile' ? '按 PowerTools 客户端的算法，10 条的 P20 取第 3 条。分位数只使用读完的报价。' :
          '普通百分位向上取整，10 条的 P20 取第 2 条。选择前 20% 均价则取前两条的平均值。'));
      } else if (rule.source === 'guide') {
        reference.append(select('CM 指标', Object.entries(GUIDE_LABELS), rule.indicator, v => change(rule, 'indicator', v)),
          node('small', '', '按卡牌的实际闪卡属性读取。优先使用 Manabase 已提供的同一指标，缺少时读取 CM 每日指南。'));
      } else {
        const modes = node('div', 'p-grid',
          select('比较方式', Object.entries(PRICE_MODES), rule.operation, v => change(rule, 'operation', v)));
        if (rule.operation === 'percentile') modes.append(numeric('结果百分位（%）', rule, 'percentile', 0, 100));
        reference.append(modes);
        if (rule.inputs.length) {
          const method = rule.operation === 'percentile' ? `P${rule.percentile}` : PRICE_MODES[rule.operation];
          const formula = node('div', 'p-toolbar p-formula', node('strong', '', method));
          for (const [i, id] of rule.inputs.entries()) {
            if (i) formula.append(rule.operation === 'first' ? '→' : '·');
            if (id.startsWith('cm:')) formula.append(node('span', '', inputName(id)));
            else {
              const link = button(inputName(id), () => { librarySearch.rules = ''; chosen.rules = id; render(); });
              link.title = `编辑策略 · ${inputName(id)}`;
              formula.append(link);
            }
          }
          reference.append(formula);
        }
        const inputs = node('div', 'p-choices');
        const refs = config.rules.filter(r => r.id !== rule.id).map(r => r.id).concat(Object.keys(GUIDE_LABELS).map(k => `cm:${k}`));
        for (const id of refs) {
          inputs.append(check(inputName(id), rule.inputs.includes(id), on => {
            rule.inputs = on ? [...rule.inputs, id] : rule.inputs.filter(ref => ref !== id);
            markDirty();
            render();
          }));
        }
        const inputSearch = node('input');
        inputSearch.type = 'search';
        inputSearch.placeholder = '搜索策略或 CM 指标';
        inputSearch.setAttribute('aria-label', '搜索组合输入');
        const filterInputs = () => {
          const query = normalName(inputSearch.value);
          for (const option of inputs.children) option.hidden = !normalName(option.textContent).includes(query);
        };
        inputSearch.addEventListener('input', filterInputs);
        reference.append(node('div', 'p-toolbar p-spread',
          node('strong', '', `已选 ${rule.inputs.length} 项 · 可多选，至少 2 项`), inputSearch), inputs);
        if (rule.operation === 'median') reference.append(node('small', '',
          '按价格排序，取中间值。偶数项取正中两项的平均价，按最小货币单位四舍五入。'));
        if (rule.operation === 'first') {
          reference.append(node('small', '', '按下方顺序取第一项有报价的结果。启用备用价的行需要手动勾选。'));
          rule.inputs.forEach((id, index) => {
            const move = step => {
              rule.inputs.splice(index, 1);
              rule.inputs.splice(index + step, 0, id);
              markDirty();
              render();
            };
            const up = button('↑', () => move(-1)), down = button('↓', () => move(1));
            up.disabled = index === 0;
            down.disabled = index === rule.inputs.length - 1;
            up.setAttribute('aria-label', `上移 ${inputName(id)}`);
            down.setAttribute('aria-label', `下移 ${inputName(id)}`);
            reference.append(node('div', 'p-toolbar', up, down, node('span', '', `${index + 1}. ${inputName(id)}`)));
          });
        } else {
          reference.append(check('要求所有输入都有报价', rule.requireAll, on => change(rule, 'requireAll', on)));
          if (!rule.requireAll) reference.append(numeric('至少几项有有效报价', rule, 'minInputs', 1, Math.max(1, rule.inputs.length)));
          reference.append(node('small', '', rule.requireAll ? '缺任意一项就跳过该卡。可嵌套其他组合，保存时会检查循环引用。' :
            '例如选 6 项，要求至少 4 项有报价。仅使用有效价比较，缺项时需手动勾选。'));
        }
      }
      const pricing = node('div', 'p-grid',
        numeric('价格倍率（%）', rule, 'percent', 0.01, 1000, '0.01'),
        numeric(`固定加减（${config.currency}）`, rule, 'offset', -100000, 100000, '0.01'),
        select('四舍五入到', [1, 5, 10, 50, 100].map(n => [n, money(n)]), rule.round, v => change(rule, 'round', Number(v))));
      editor.append(reference, node('div', 'p-section', pricing,
        check('套用品相系数', rule.condition, on => change(rule, 'condition', on, false)),
        node('small', '', `先乘倍率和可选的品相系数，再加减、取整。低 2 分填 −0.02。底价仅在最终策略生效一次。`)));
    }

    function floorsEditor() {
      const table = node('table', 'p-floors');
      const head = table.createTHead().insertRow();
      for (const label of ['罕贵度', '普通 · Regular', '闪卡 · Foil', '']) head.append(node('th', '', label));
      const tbody = table.createTBody();
      for (const [i, row] of config.floors.entries()) {
        const tr = tbody.insertRow();
        const title = tr.insertCell();
        if (i === 0) title.append('Other · 兜底');
        else {
          const input = edit(`罕贵度 ${i}`, row, 'rarity').lastElementChild;
          input.placeholder = '如 Radiance';
          title.append(input);
        }
        for (const finish of ['regular', 'foil']) {
          const input = numeric(`${row.rarity} ${finish}`, row, finish, 0, 100000, '0.01').lastElementChild;
          if (i) input.placeholder = config.floors[0][finish];
          else input.addEventListener('input', () => {
            for (const other of [...tbody.rows].slice(1)) other.cells[finish === 'regular' ? 1 : 2].firstElementChild.placeholder = input.value;
          });
          tr.insertCell().append(input);
        }
        const end = tr.insertCell();
        if (i) {
          const remove = button('×', () => { config.floors.splice(i, 1); markDirty(); render(); }, 'p-quiet p-danger');
          remove.setAttribute('aria-label', `移除 ${row.rarity}`);
          end.append(remove);
        }
      }
      const add = button('＋ 添加罕贵度', () => {
        config.floors.push({ rarity: '', regular: '', foil: '' });
        markDirty();
        render();
        main.querySelector('.p-floors tbody tr:last-child input').focus();
      });
      const rows = node('div', '', node('div', 'p-toolbar p-spread', node('h3', '', `每张最低价 · ${config.currency}`), add), table);
      const conditions = node('div', 'p-grid p-conditions', ...CONDITIONS.map(c => numeric(c, config.conditions, c, 1, 200)));
      const options = node('div', '', node('h3', '', '底价规则'),
        node('p', 'p-note', '空格继承同一列的 Other。按完整罕贵度名称匹配，忽略大小写。最终价至少为 0.02。没有有效报价时跳过该卡。'),
        check('闪卡填 0 时沿用该行普通卡底价（PowerTools）', config.zeroFoilUsesRegular,
          on => change(config, 'zeroFoilUsesRegular', on, false)),
        node('div', 'p-section', node('strong', '', '品相系数（%）'), conditions,
          node('small', '', '仅影响勾选「套用品相系数」的策略，100 表示原价。')));
      options.append(node('div', 'p-section', numeric('降价提醒阈值（%）', config, 'reviewDrop', 0, 100),
        node('small', '', '降幅达到阈值时不自动勾选草稿。设为 0 可关闭。Riftbound 的 Overnumbered 和 Signed Showcase 若没有专属底价，也会提示核对。')));
      options.append(node('div', 'p-section', numeric('组合价差提醒阈值（%）', config, 'reviewSpread', 0, 1000),
        node('small', '', '例如填 30，组合中最高价比最低价高出至少 30% 时留待手动勾选。仅提醒时把低于底价的输入视作底价。备用顺序不比较，0 表示关闭。')));
      if (config.currency === 'GBP') options.append(node('div', 'p-section', edit('每日 CM 指南汇率 · 1 EUR = ? GBP', config, 'gbpRate', {
        numeric: true, min: 0, max: 10, step: '0.00000001', placeholder: '自动使用 ECB 参考汇率',
      }), node('small', '', '仅对 CM 每日文件中的欧元金额换算。Manabase 已转换的报价直接使用。')));
      main.append(node('div', 'p-floor-layout', rows, options));
    }

    function download(name, contents, type) {
      const url = URL.createObjectURL(new Blob([contents], { type }));
      const link = node('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }

    function downloadJson(name, data) {
      download(name, JSON.stringify(data, null, 2), 'application/json');
    }

    function filePicker(label, maxBytes, accept) {
      const input = node('input');
      input.type = 'file';
      input.accept = '.json,application/json';
      input.addEventListener('change', async () => {
        const file = input.files[0];
        if (!file) return;
        try {
          if (file.size > maxBytes) throw new Error('文件过大，请按游戏或批次拆分。');
          const data = JSON.parse((await file.text()).replace(/^\uFEFF/, ''));
          if (!input.isConnected || !panel.open || busyMode) return;
          accept(data);
        } catch (error) {
          status(`导入失败 · ${error.message}`, true);
        } finally { input.value = ''; }
      });
      return field(label, input);
    }

    function filesEditor() {
      const settings = filePicker('导入策略配置（JSON）', 1024 * 1024, data => {
        data = loadProfile(data);
        if (!window.confirm(`载入 ${data.competitors.length} 个卖家组、${data.rules.length} 条策略和 ${data.floors.length} 行底价？保存设置后生效。`)) return;
        config = data;
        chosen.rules = config.active;
        chosen.competitors = config.competitors[0].id;
        librarySearch.rules = librarySearch.competitors = '';
        markDirty();
        clearResults();
        status('已载入配置。核对后点击「保存设置」。');
        render();
      });
      const exportSettings = button('导出策略配置', () => {
        validate(config);
        downloadJson(`P9-Pricing-${api.game}-${config.currency}.json`, config);
      });
      const reset = button('恢复初始示例', () => {
        if (!window.confirm('载入初始策略和 Manabase 当前底价？保存前可以撤销。')) return;
        config = pricingDefaults(api.game, meta);
        markDirty();
        clearResults();
        render();
      }, 'p-quiet');
      main.append(node('h3', '', '策略与黑名单'), node('p', 'p-note', '配置按游戏和币种保存在当前浏览器。多游戏配置包只载入当前游戏。导出文件含本店用户名和黑名单，请自行保管。'),
        node('div', 'p-section', settings, node('div', 'p-actions', exportSettings, reset)));
      const example = button('下载报价示例', () => {
        const sample = entries[0]?.item;
        const offer = { seller: 'ExampleSeller', country: 'GB', commercial: 1, sales: 3200, rating: 2, quantity: 1, condition: 'NM', price: '2.50' };
        downloadJson('P9-offers-example.json', { version: 1, game: api.game, currency: meta.currency, asOf: 'YYYY-MM-DDTHH:mm:ssZ',
          ownSeller: 'YourCardmarketName', cards: [{ product_id: sample?.product_id || 1, language_id: sample?.language_id || 1,
            foil: sample?.foil || false, offers: [offer] }] });
      });
      const quotes = filePicker('载入完整挂单快照（JSON，仅本次打开有效）', 32 * 1024 * 1024, data => {
        priceFile = parseOfferFile(data, api.game, meta.currency);
        clearResults();
        render();
        status(`已载入 ${priceFile.byCard.size} 个卡牌版本，竞品报价仅使用本文件。`);
      });
      const controls = node('div', 'p-actions', example);
      if (priceFile) controls.append(button('移除快照，恢复所选行情', () => {
        priceFile = null;
        clearResults();
        status(config.marketSource === 'cardmarket' ? '已改用 Cardmarket 分页。' : '已改用 Manabase 行情。');
        render();
      }));
      main.append(node('div', 'p-section', node('h3', '', '可选 · 使用自己的完整挂单'),
        node('p', 'p-note', '可在「批量定价」选择 Cardmarket 商品页分页。也可在这里导入 24 小时内的同币种完整报价快照，优先于网页来源。按产品编号、语言和卡面匹配，缺少对应版本时跳过该项。'),
        quotes, controls, node('small', '', 'commercial 为 0 私人、1 专业、2 Powerseller。rating 为 1–5（由高至低），0 未评级。ownSeller 用于排除自己的挂单。')));
    }

    function rowChanged(entry) {
      return entry.result?.cents != null && minorUnits(entry.item.price) !== entry.result.cents && !entry.saved && !entry.failure;
    }

    function selectable(entry) {
      if (entry.blocked || entry.saved || entry.failure || phase === 'review') return false;
      if (phase === 'choose') return true;
      if (entry.item.source === 'cardmarket' && !stockLive()) return false;
      if (entry.item.source === 'local' && root.dataset.manage !== 'yes') return false;
      return rowChanged(entry);
    }

    function needsReview(result) {
      return result?.largeDrop || result?.reviewFloor || result?.wideSpread;
    }

    function showBreakdown(entry) {
      const { result, item, plan } = entry;
      if (entry.blocked) return node('span', 'p-hint', entry.blocked);
      if (!result) return node('span', 'p-hint', phase === 'choose' ? '待预览' : '未计算');
      const summary = [];
      if (entry.saved) summary.push('已回读确认');
      if (entry.failure) summary.push(entry.failure);
      if (result.reason) summary.push(result.reason);
      if (result.floored) summary.push(`底价 ${money(result.floor)}`);
      if (result.limited) summary.push(result.incomplete ? '行情截断或漏项' : '低价样本');
      if (result.partial) summary.push('部分输入缺价');
      if (result.fallback) summary.push('使用备用价');
      if (result.largeDrop) summary.push(`降价 ≥ ${config.reviewDrop ?? 20}%`);
      if (result.reviewFloor) summary.push('请核对专属底价');
      if (result.wideSpread) summary.push(`组合价差 ≥ ${config.reviewSpread}%`);
      if (!summary.length) summary.push(minorUnits(item.price) === result.cents ? '同价' : inputName(plan.rootId));
      const heading = node('summary', entry.failure || result.reason || needsReview(result) ? 'p-danger' : '', summary.join(' · '));
      if (!result.trace.size) return node('span', 'p-hint', summary.join(' · '));
      const details = node('details', '', heading);
      for (const [id, line] of result.trace) {
        const rule = plan.ordered.get(id);
        const formula = [money(line.base)];
        if (Number(rule.percent) !== 100) formula.push(`× ${rule.percent}%`);
        if (rule.condition) formula.push(`× ${line.factor}%`);
        const offset = minorUnits(rule.offset);
        if (offset) formula.push(`${offset < 0 ? '−' : '+'} ${money(Math.abs(offset))}`);
        if (rule.round !== 1) formula.push(`取整到 ${money(rule.round)}`);
        const calc = node('div', 'p-calc', node('strong', '', `${line.name} · ${money(line.cents)}`),
          node('small', '', line.reason || line.detail));
        if (line.cents != null) calc.append(node('small', '', formula.join(' ')));
        if (line.sample) calc.append(node('small', '', line.sample));
        details.append(calc);
      }
      details.append(node('small', '', `${item.rarity || 'Other'} · ${item.foil ? 'Foil' : 'Regular'} 底价 ${money(result.floor)}` +
        (result.regularMinimum ? '（闪卡填 0，沿用普通卡）' : '')));
      return details;
    }

    function renderRow(tr, entry) {
      const { item, result } = entry;
      const checkbox = node('input');
      checkbox.type = 'checkbox';
      checkbox.setAttribute('aria-label', `选择 ${item.name} #${item.id}`);
      checkbox.checked = entry.selected;
      checkbox.disabled = !selectable(entry);
      checkbox.addEventListener('change', () => {
        entry.selected = checkbox.checked;
        refreshSummary();
        footer();
      });
      const identity = node('td', '', node('strong', '', item.name));
      const kind = item.source === 'cardmarket' ? `在售 #${item.article_id}` : item.source === 'local' ? '本地' : '草稿';
      identity.append(node('small', '', [item.expansion, item.number && `#${item.number}`, item.rarity].filter(Boolean).join(' · ')),
        node('small', '', [kind, item.location].filter(Boolean).join(' · ')));
      const detail = node('td', '', `${item.condition} · ${item.language || '—'}`,
        node('small', '', `${item.foil ? 'Foil' : 'Regular'} × ${item.quantity}`));
      const old = minorUnits(item.price);
      const delta = old == null || result?.cents == null ? null : result.cents - old;
      const price = node('td', '', node('strong', '', money(result?.cents)));
      if (delta) price.append(node('small', delta > 0 ? 'p-up' : 'p-down', `${delta > 0 ? '+' : '−'}${money(Math.abs(delta))}`));
      tr.replaceChildren(node('td', '', checkbox), identity, detail, node('td', '', money(old)), price, node('td', '', showBreakdown(entry)));
    }

    function shownRows() {
      if (phase === 'review') return entries.filter(e => e.selected && rowChanged(e));
      const needle = normalName(search);
      return entries.filter(entry => {
        if (filter === 'changed' && !rowChanged(entry)) return false;
        if (filter === 'skipped' && !(entry.blocked || entry.failure || entry.result?.reason)) return false;
        if (filter === 'limited' && !(entry.result?.limited || entry.result?.partial || entry.result?.fallback)) return false;
        if (filter === 'floor' && !entry.result?.floored) return false;
        if (filter === 'review' && !needsReview(entry.result)) return false;
        if (filter === 'lower' && !(rowChanged(entry) && entry.result.cents < minorUnits(entry.item.price))) return false;
        if (filter === 'higher' && !(rowChanged(entry) && entry.result.cents > minorUnits(entry.item.price) && entry.item.price != null)) return false;
        if (filter === 'saved' && !entry.saved) return false;
        const i = entry.item;
        return !needle || normalName([i.name, i.expansion, i.location, i.number, i.product_id, i.rarity, i.language].join(' ')).includes(needle);
      });
    }

    function refreshSummary() {
      const summary = get('price-summary');
      if (!summary) return;
      const shown = shownRows();
      const pool = shown.filter(selectable);
      const selected = shown.filter(e => e.selected);
      const master = get('price-check-all');
      master.disabled = !pool.length;
      master.checked = !!pool.length && pool.every(e => e.selected);
      master.indeterminate = !master.checked && pool.some(e => e.selected);
      const parts = [`筛选 ${shown.length} / ${entries.length} 行`, `已选 ${selected.length}`];
      if (phase !== 'choose') {
        parts.push(`有差价 ${shown.filter(rowChanged).length}`, `已保存 ${shown.filter(e => e.saved).length}`);
        if (selected.length) {
          const total = selected.reduce((sum, e) => sum + (e.result?.cents || 0) * e.item.quantity, 0);
          parts.push(`所选新价合计 ${money(total)}`);
        }
      }
      summary.textContent = parts.join('  ·  ');
    }

    function renderTable() {
      const wrap = get('price-table');
      const shown = shownRows();
      visibleRows.clear();
      const pager = get('price-pages');
      const total = Math.ceil(shown.length / pageSize);
      tablePage = Math.min(tablePage, Math.max(0, total - 1));
      pager.replaceChildren();
      if (total > 1) {
        const move = step => { tablePage += step; renderTable(); wrap.scrollTop = 0; };
        const prev = button('上一页', () => move(-1));
        const next = button('下一页', () => move(1));
        prev.disabled = tablePage === 0;
        next.disabled = tablePage + 1 === total;
        pager.append(prev, `${tablePage + 1} / ${total}`, next);
      }
      if (!shown.length) {
        const placeholder = node('div', 'p-empty p-hint', entries.length ? '没有符合当前筛选的卡牌。' : '当前范围没有可定价的单卡。');
        wrap.replaceChildren(placeholder);
        get('price-summary').textContent = `筛选 0 / ${entries.length} 行`;
        return;
      }
      const table = node('table');
      table.setAttribute('aria-label', '单卡定价预览');
      const head = table.createTHead().insertRow();
      const master = node('input');
      master.id = 'price-check-all';
      master.type = 'checkbox';
      master.setAttribute('aria-label', '勾选当前筛选的全部可选行');
      master.addEventListener('change', () => {
        for (const entry of shownRows().filter(selectable)) entry.selected = master.checked;
        renderTable();
        footer();
      });
      head.append(node('th', '', master));
      for (const label of ['卡牌 / 系列', '品相 / 数量', '原价', '建议价', '定价依据 · 展开查看明细']) head.append(node('th', '', label));
      const body = table.createTBody();
      for (const entry of shown.slice(tablePage * pageSize, (tablePage + 1) * pageSize)) {
        const tr = body.insertRow();
        visibleRows.set(entry, tr);
        renderRow(tr, entry);
      }
      wrap.replaceChildren(table);
      refreshSummary();
    }

    function previewEditor() {
      const box = node('div', 'p-preview');
      const choices = config.rules.map(r => [r.id, r.name]);
      const scopes = listing ? [['selected', '已勾选的草稿'], ['filtered', '当前筛选的全部草稿'], ['all', '当前标签全部草稿']] :
        [['page', '本页单卡'], ['all', '当前筛选的全部库存页']];
      if (phase === 'review') {
        const selected = entries.filter(e => e.selected && rowChanged(e));
        const live = selected.filter(e => e.item.source === 'cardmarket').length;
        const oldSum = selected.reduce((sum, e) => sum + (minorUnits(e.item.price) || 0) * e.item.quantity, 0);
        const newSum = selected.reduce((sum, e) => sum + e.result.cents * e.item.quantity, 0);
        const missing = selected.some(e => minorUnits(e.item.price) == null);
        const sample = selected.filter(e => e.result.limited || e.result.partial || e.result.fallback).length;
        const alerts = selected.filter(e => needsReview(e.result)).length;
        box.append(node('h3', '', `核对 ${selected.length} 行 · ${missing ? '含未定价行' : money(oldSum)} → ${money(newSum)}`),
          node('p', 'p-warning', live ? `${live} 行将立即修改 Cardmarket 在售价格。` : listing ? '仅修改 Listing Studio 草稿价格。上架需在 Manabase 另行操作。' : '仅更新 Manabase 本地库存价格。',
            sample ? ` 其中 ${sample} 行使用了低价样本、部分输入或备用价。` : '',
            alerts ? ` ${alerts} 行有降价、价差或专属底价提醒。` : ''));
        if (live) {
          const confirm = check('我已核对这些实时在售价格，同意立即提交到 Cardmarket。', false, () => footer());
          confirm.firstElementChild.id = 'price-live-ack';
          box.append(confirm);
        }
      } else {
        box.append(node('div', 'p-grid',
          select('定价范围', scopes, scope, async v => { scope = v; await loadRows(); }),
          select('使用策略', choices, config.active, v => change(config, 'active', v)),
          select('闪卡策略', [['', '与普通卡相同'], ...choices], config.foilRule, v => change(config, 'foilRule', v)),
          !priceFile ? select('竞品行情来源', [['manabase', 'Manabase 低价报价'], ['cardmarket', 'Cardmarket 商品页分页']],
            config.marketSource, v => change(config, 'marketSource', v)) : null));
        const direct = config.marketSource === 'cardmarket';
        const mode = priceFile ? `报价文件 · ${priceFile.byCard.size} 个版本 · ${new Date(priceFile.captured).toLocaleString()}` :
          direct ? '逐页读取同版本标价，不含运费和结账附加税。无法核对完整性时跳过该项。' :
            'Manabase 最多返回 15 条低价报价。满 15 条时跳过分位数和前 N% 均价，建议切换 Cardmarket 分页。';
        box.append(node('div', 'p-toolbar p-spread', node('span', 'p-hint', mode), priceFile ? null : direct ?
          check(`满 300 条时按国家或卖家类型分组（最多追加 ${CM_EXTRA_PAGES} 次）`, config.splitMarkets, value => change(config, 'splitMarkets', value)) :
          check('按排名取价时也跳过满 15 条的样本', config.strictMarket, value => change(config, 'strictMarket', value))));
      }
      const summary = node('div', 'p-summary');
      summary.id = 'price-summary';
      const toolbar = node('div', 'p-toolbar', summary);
      if (phase !== 'review') {
        const query = node('input', 'p-search');
        query.type = 'search';
        query.value = search;
        query.placeholder = '搜索卡名、系列、库位…';
        query.setAttribute('aria-label', '筛选结果');
        query.addEventListener('input', () => { tablePage = 0; search = query.value; renderTable(); footer(); });
        toolbar.append(query);
        if (phase === 'results') {
          const filterControl = select('显示结果', [['all', '全部结果'], ['changed', '有差价'], ['lower', '降价'], ['higher', '涨价'],
            ['floor', '触发底价'], ['review', '降价 / 价差 / 核对底价'], ['skipped', '缺价或跳过'], ['limited', '样本 / 缺项 / 备用价'], ['saved', '已保存']],
            filter, v => { tablePage = 0; filter = v; renderTable(); footer(); });
          toolbar.append(filterControl.lastElementChild);
        }
      }
      const pager = node('div', 'p-actions');
      pager.id = 'price-pages';
      toolbar.append(pager);
      const wrap = node('div', 'p-results');
      wrap.id = 'price-table';
      const progress = node('progress');
      progress.id = 'price-progress';
      progress.hidden = true;
      box.append(toolbar, progress, wrap);
      main.append(box);
      renderTable();
    }

    function lock(mode) {
      busyMode = mode;
      main.disabled = !!mode;
      get('price-close').disabled = !!mode;
      for (const tab of nav) tab.disabled = !!mode || phase === 'review';
      footer();
    }

    function render() {
      for (const tab of nav) {
        tab.setAttribute('aria-pressed', String(tab.dataset.tab === view));
        tab.disabled = !!busyMode || phase === 'review';
      }
      const previous = main.querySelector('.p-edit');
      const editorTop = previous?.scrollTop;
      const optionsTop = previous?.querySelector('.p-choices')?.scrollTop;
      const prevSearch = previous?.querySelector('input[type=search]')?.value;
      main.replaceChildren();
      if (view === 'preview') previewEditor();
      else if (view === 'rules' || view === 'competitors') {
        library();
        const editor = main.querySelector('.p-edit');
        if (editor.dataset.entry === previous?.dataset.entry) {
          editor.scrollTop = editorTop;
          const inputSearch = editor.querySelector('input[type=search]');
          if (prevSearch && inputSearch) {
            inputSearch.value = prevSearch;
            inputSearch.dispatchEvent(new Event('input'));
          }
          const options = editor.querySelector('.p-choices');
          if (options && optionsTop) options.scrollTop = optionsTop;
        }
      }
      else if (view === 'floors') floorsEditor();
      else filesEditor();
      footer();
    }

    function footer() {
      actions.replaceChildren();
      if (busyMode) {
        if (busyMode === 'write') {
          const stop = button(stopAfter ? '正在停止…' : '当前组后停止', () => { stopAfter = true; footer(); });
          stop.disabled = stopAfter;
          actions.append(stop);
        } else actions.append(button('停止读取', () => controller?.abort()));
        return;
      }
      if (!config) return;
      if (dirty && savedConfig) actions.append(button('撤销更改', () => {
        config = structuredClone(savedConfig);
        dirty = false;
        clearResults();
        status('已恢复上次保存的配置。');
        render();
      }));
      if (dirty) actions.append(button('保存设置', saveConfig, 'primary'));
      if (view !== 'preview') {
        if (!dirty) actions.append(button('返回批量定价', () => { view = 'preview'; render(); }, 'primary'));
        return;
      }
      const selected = shownRows().filter(e => e.selected);
      if (phase === 'review') {
        const confirm = button('确认写入 ' + selected.length + ' 行', apply, 'primary');
        const ack = get('price-live-ack');
        confirm.disabled = !selected.length || !!ack && !ack.checked;
        actions.append(button('返回预览', () => { phase = 'results'; status(''); render(); }), confirm);
      } else if (phase === 'results') {
        if (entries.some(e => e.saved || e.failure)) actions.append(button('重新读取', loadRows));
        else actions.append(button('重新选卡', () => { clearResults(); status(''); render(); }));
        if (entries.some(e => e.pending)) actions.append(button('继续读取', () => runPreview(true)));
        const report = button('导出核价 CSV', () => {
          const rows = shownRows();
          download(`P9-Pricing-${api.game}-${meta.currency}-${new Date().toISOString().slice(0, 10)}.csv`,
            pricingReport(rows), 'text/csv;charset=utf-8');
          status(`已导出当前筛选的 ${rows.length} 行，含各策略的价格和缺价标记。`);
        });
        report.title = '导出当前筛选的全部结果页，包含未勾选的行';
        report.disabled = !shownRows().length;
        actions.append(report);
        if (!listing && !stockLive() && !entries.some(e => e.item.source === 'local' && root.dataset.manage === 'yes')) return;
        const review = button(`核对改价 · ${selected.length}`, () => {
          if (selected.some(e => e.item.source === 'cardmarket') && !stockLive()) {
            throw new Error(stockAccess(root).message);
          }
          const included = new Set(selected);
          for (const e of entries) e.selected = included.has(e);
          tablePage = 0;
          phase = 'review';
          status('核对范围、金额和报价来源后确认。');
          render();
        }, 'primary');
        review.disabled = !selected.length;
        actions.append(review);
      } else {
        actions.append(button('重新读取', loadRows));
        const run = button(`${dirty ? '保存并' : ''}预览 · ${selected.length} 行`, () => runPreview(false), 'primary');
        run.disabled = !selected.length;
        actions.append(run);
      }
    }

    async function loadRows() {
      entries = [];
      tablePage = 0;
      phase = 'choose';
      search = '';
      filter = 'all';
      controller = new AbortController();
      const { signal } = controller;
      lock('read');
      status('正在读取卡牌…');
      try {
        let raw;
        if (listing) {
          batch = currentBatch(root, meta);
          contextLabel.textContent = `Listing Studio · ${batch.name} · ${meta.currency}`;
          const items = await api.draft(batch.id, signal);
          if (currentBatch(root, meta).id !== batch.id) throw new Error('当前标签已变更，请重新读取。');
          raw = filterDraft(items, root, scope);
        } else {
          const params = stockParams(root, scope === 'all');
          contextLabel.textContent = `Stock · ${params.set || 'All sets'} · ${meta.currency}${stockLive() ? '' : ' · 在售只读'}`;
          raw = await readStock(api, params, scope === 'all', signal);
        }
        entries = raw.map(row => {
          const item = pricingItem(row, meta, listing ? 'draft' : 'stock');
          const blocked = priceEligibility(item, api.game, meta.currency);
          return { item, raw: row, blocked, selected: !blocked };
        });
        status(listing ? '勾选需要预览的草稿。写入草稿后仍由你决定何时上架。' :
          stockAccess(root).message);
      } catch (error) {
        status(signal.aborted ? '读取已停止。' : error.message, true);
      } finally {
        lock('');
        render();
      }
    }

    async function runPreview(resume) {
      if (busyMode) return;
      if (dirty) saveConfig();
      validate(config);
      if (getSettings() !== revision) throw new Error('设置已在另一标签页更新，请重新打开定价。');
      if (!resume) {
        const targets = new Set(shownRows().filter(e => e.selected && !e.blocked && !e.saved && !e.failure));
        for (const e of entries) {
          e.pending = targets.has(e);
          e.selected = false;
        }
        phase = 'results';
        filter = 'all';
        render();
      }
      const pending = entries.filter(e => e.pending);
      if (!pending.length) return;
      controller = new AbortController();
      lock('preview');
      const bar = get('price-progress');
      bar.hidden = false;
      bar.value = 0;
      bar.max = pending.length;
      status(`读取 ${pending.length} 行报价…`);
      try {
        await previewPrices(pending, config, api, priceFile, cache, controller, (message, entry) => {
          status(message);
          if (!entry) return;
          entry.pending = false;
          // Live stock and incomplete comparisons always require an explicit selection.
          entry.selected = rowChanged(entry) && entry.item.source === 'draft' &&
            !entry.result.partial && !entry.result.incomplete && !entry.result.fallback && !needsReview(entry.result);
          if (visibleRows.has(entry)) renderRow(visibleRows.get(entry), entry);
          bar.value++;
        });
        const missing = entries.filter(e => e.blocked || e.result?.reason).length;
        status(`预览完成 · ${missing} 行缺价或跳过。${listing ? '展开定价依据可查看每个输入。' : stockAccess(root).message}`);
      } catch (error) {
        status(error.name === 'AbortError' ? '已暂停。可继续读取剩余行，或先核对已有结果。' : error.message, true);
      } finally {
        lock('');
        render();
      }
    }

    function refreshNative() {
      if (!changedRows) return;
      if (listing) {
        const tab = root.querySelector('#ls-tabs [role="tab"][aria-selected="true"]');
        if (tab && text(tab.firstElementChild) === textValue(batch.name)) tab.click();
      } else root.querySelector('#stock-sort')?.dispatchEvent(new Event('change', { bubbles: true }));
      changedRows = false;
    }

    async function apply() {
      if (busyMode || phase !== 'review') return;
      const selected = shownRows().filter(e => e.selected && rowChanged(e));
      if (!selected.length) return;
      const live = selected.some(e => e.item.source === 'cardmarket');
      if (live && (!stockLive() || !get('price-live-ack')?.checked)) throw new Error('请确认在售价格，并检查实时编辑是否开启。');
      if (getSettings() !== revision) throw new Error('配置已变化，请重新打开并预览。');
      if (selected.some(e => e.item.source === 'local') && root.dataset.manage !== 'yes') throw new Error('当前账号无法编辑库存。');
      if (priceFile && Date.now() - priceFile.captured > 86400000) throw new Error('报价快照已过期。');
      const ready = () => {
        if (stopAfter) return false;
        if (listing && currentBatch(root, meta).id !== batch.id) throw new Error('当前标签已变化，已停止。');
        if (live && !stockLive()) throw new Error('实时编辑已结束，已停止。');
        if (priceFile && Date.now() - priceFile.captured > 86400000) throw new Error('报价快照已过期，已停止。');
        if (getSettings() !== revision) throw new Error('设置已变化，已停止。');
        return true;
      };
      const write = async () => {
        const latest = await api.state();
        if (latest.currency !== meta.currency || (live && !latest.currency_confirmed) ||
            (batch && currentBatch(root, latest).id !== batch.id)) throw new Error('标签或币种已变化，请重新预览。');
        return savePrices(selected, { meta, batch }, api, { ready, progress: count => {
          status(`已回读确认 ${count} / ${selected.length} 行…`);
          for (const [e, tr] of visibleRows) if (e.saved || e.failure) renderRow(tr, e);
        } });
      };
      stopAfter = false;
      lock('write');
      status('正在重新核对原价和卡牌版本…');
      const preventLeave = event => { event.preventDefault(); event.returnValue = ''; };
      window.addEventListener('beforeunload', preventLeave);
      try {
        const count = navigator.locks ? await navigator.locks.request(`p9-pricing-${api.game}`, { ifAvailable: true }, lock => {
          if (!lock) throw new Error('其他标签页正在改价，请等待完成。');
          return write();
        }) : await write();
        const failures = selected.filter(e => e.failure).length;
        status(`${stopAfter ? '已停止' : '核对完成'} · 已保存 ${count} 行，${failures} 行需重新检查。`, !!failures);
      } catch (error) {
        status(error.message, true);
      } finally {
        window.removeEventListener('beforeunload', preventLeave);
        changedRows ||= selected.some(e => e.saved || e.failure);
        phase = 'results';
        search = '';
        filter = 'all';
        lock('');
        render();
        refreshNative();
      }
    }

    async function open() {
      if (panel.open || !featureEnabled('show-pricing')) return;
      if (dialog.open) dialog.close();
      if (busyMode) return;
      view = 'preview';
      phase = 'choose';
      entries = [];
      config = null;
      chosen.rules = chosen.competitors = null;
      librarySearch.rules = librarySearch.competitors = '';
      priceFile = null;
      batch = null;
      changedRows = dirty = false;
      contextLabel.textContent = listing ? 'Listing Studio' : 'Stock management';
      main.replaceChildren();
      controller = new AbortController();
      lock('read');
      status('读取游戏和账户币种…');
      panel.showModal();
      try {
        api = pricingApi(root);
        meta = await api.state(controller.signal);
        if (!['GBP', 'EUR'].includes(meta.currency) || !meta.strategy_countries || !Array.isArray(meta.languages) ||
            (!listing && root.dataset.currency !== meta.currency)) throw new Error('请在 Manabase 核对当前币种和游戏。');
        key = `p9.manabase.pricing.v1.${api.game}.${meta.currency}`;
        revision = getSettings();
        const selected = root.querySelector('#ls-rows input[data-select]:checked');
        scope = listing ? (selected ? 'selected' : 'filtered') : 'page';
        try {
          config = revision ? loadProfile(JSON.parse(revision)) : pricingDefaults(api.game, meta);
        } catch (error) {
          if (!revision) throw error;
          // Never overwrite a damaged or incompatible profile just by opening the panel.
          lock('');
          for (const tab of nav) tab.disabled = true;
          status(`无法读取已保存的定价配置 · ${error.message}`, true);
          main.append(node('h3', '', '恢复定价设置'),
            node('p', 'p-note', '可以先备份原文件，然后载入示例或导入之前的配置。只有保存设置后才会替换原文件。'),
            node('div', 'p-section p-actions',
              button('备份原配置', () => download(`P9-Recovery-${api.game}-${meta.currency}.json`, revision, 'application/json')),
              button('载入初始示例', async () => {
                config = pricingDefaults(api.game, meta);
                savedConfig = null;
                dirty = true;
                await loadRows();
                status('已载入示例。请核对配置或在「导入导出」载入备份，再保存。');
              }, 'primary')));
          return;
        }
        savedConfig = structuredClone(config);
        await loadRows();
      } catch (error) {
        lock('');
        for (const tab of nav) tab.disabled = true;
        status(error.name === 'AbortError' ? '读取已停止。请重新打开定价。' : error.message, true);
      }
    }

    function close() {
      if (busyMode || dirty && !window.confirm('放弃尚未保存的定价设置？')) return;
      panel.close();
      entries = [];
      visibleRows.clear();
      priceFile = null;
      main.replaceChildren();
      actions.replaceChildren();
    }
    for (const tab of nav) tab.addEventListener('click', () => {
      view = tab.dataset.tab;
      if (!dirty) status('');
      render();
    });
    panel.addEventListener('cancel', event => { event.preventDefault(); close(); });
    get('price-close').addEventListener('click', close);
    menu.addEventListener('click', open);
    openButton.addEventListener('click', open);
    return () => {
      const visible = featureEnabled('show-pricing');
      menu.hidden = openButton.hidden = !visible;
      if (!visible && panel.open && !busyMode) close();
    };
  }

  function bindFeatureSettings(effects) {
    function update(id, enabled) {
      const input = get(id);
      if (input.checked === enabled) return;
      input.checked = enabled;
      effects[id]?.(id);
    }

    for (const { id, key } of FEATURE_SETTINGS) {
      const input = get(id);
      input.addEventListener('change', () => {
        if (useGmStorage) GM_setValue(key, input.checked);
        else localStorage.setItem(key, String(input.checked));
        effects[id]?.(id);
      });
      if (useGmStorage && typeof GM_addValueChangeListener === 'function') {
        GM_addValueChangeListener(key, (_key, _old, value, remote) => {
          if (remote) update(id, value !== false);
        });
      }
    }
    if (!useGmStorage) {
      window.addEventListener('storage', ({ key, newValue }) => {
        for (const setting of FEATURE_SETTINGS) {
          if (key === null || key === setting.key) update(setting.id, newValue !== 'false');
        }
      });
    }
  }

  function bindLauncher(launcher, openMenu) {
    let savedPosition = readPosition();
    let drag;
    let suppressPointerClick = false;

    function readPosition() {
      try {
        const position = JSON.parse(localStorage.getItem(LAUNCHER_POSITION_KEY));
        if (Number.isFinite(position?.left) && Number.isFinite(position?.top)) return position;
      } catch {
        // A corrupt value or blocked storage leaves the launcher at its default.
      }
      return null;
    }

    function place({ left, top }) {
      const viewport = window.visualViewport;
      const minLeft = viewport?.offsetLeft ?? 0;
      const minTop = viewport?.offsetTop ?? 0;
      const width = viewport?.width ?? document.documentElement.clientWidth;
      const height = viewport?.height ?? document.documentElement.clientHeight;
      const maxLeft = minLeft + Math.max(0, width - launcher.offsetWidth);
      const maxTop = minTop + Math.max(0, height - launcher.offsetHeight);
      const position = {
        left: Math.min(maxLeft, Math.max(minLeft, left)),
        top: Math.min(maxTop, Math.max(minTop, top)),
      };
      launcher.style.inset = `${position.top}px auto auto ${position.left}px`;
      return position;
    }

    function restorePosition() {
      if (savedPosition && featureEnabled('draggable-launcher')) place(savedPosition);
      else launcher.style.removeProperty('inset');
    }

    launcher.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0 || drag) return;
      suppressPointerClick = false;
      if (!featureEnabled('draggable-launcher')) return;
      const { left, top } = launcher.getBoundingClientRect();
      drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, left, top, position: null };
      launcher.setPointerCapture(event.pointerId);
    });
    function moveDrag(event) {
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      if (!drag.position && Math.hypot(dx, dy) < 6) return;
      launcher.dataset.dragging = '';
      drag.position = place({ left: drag.left + dx, top: drag.top + dy });
    }
    launcher.addEventListener('pointermove', (event) => {
      if (drag?.id === event.pointerId) moveDrag(event);
    });

    function finishDrag(event) {
      if (drag?.id !== event.pointerId) return;
      const dropped = event.type === 'pointerup';
      if (dropped) moveDrag(event);
      const { position } = drag;
      drag = null;
      delete launcher.dataset.dragging;
      suppressPointerClick = Boolean(position);
      if (position && dropped) {
        savedPosition = position;
        try {
          localStorage.setItem(LAUNCHER_POSITION_KEY, JSON.stringify(position));
        } catch {
          // The new position still applies on this page.
        }
      }
      restorePosition();
    }

    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      launcher.addEventListener(event, finishDrag);
    }
    launcher.addEventListener('click', (event) => {
      if (suppressPointerClick && event.detail > 0) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      openMenu();
    });

    function syncDragging() {
      const enabled = featureEnabled('draggable-launcher');
      launcher.toggleAttribute('data-draggable', enabled);
      launcher.title = enabled ? 'Click to open the menu. Drag to move.' : 'Click to open the menu.';
      if (!enabled && drag) {
        const { id, position } = drag;
        drag = null;
        suppressPointerClick = Boolean(position);
        delete launcher.dataset.dragging;
        if (launcher.hasPointerCapture(id)) launcher.releasePointerCapture(id);
      }
      restorePosition();
    }

    syncDragging();
    const resize = () => {
      if (drag?.position) drag.position = place(drag.position);
      else restorePosition();
    };
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('scroll', resize);
    window.addEventListener('storage', ({ key }) => {
      if (key !== LAUNCHER_POSITION_KEY && key !== null) return;
      savedPosition = readPosition();
      if (!drag) restorePosition();
    });
    return syncDragging;
  }

  const syncLauncher = bindLauncher(get('launch'), () => {
    showView('menu');
    dialog.showModal();
    focusView('menu');
  });
  get('menu-tracking').addEventListener('click', () => {
    if (featureEnabled('show-tracking')) showView('tracking');
  });
  get('menu-settings').addEventListener('click', () => showView('settings'));
  get('back').addEventListener('click', () => showView('menu'));
  get('close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (event) => { if (busy) event.preventDefault(); });
  get('file').addEventListener('change', (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    void loadFile(file);
  });
  get('overwrite').addEventListener('change', renderRows);
  get('recheck').addEventListener('click', async () => {
    if (!featureEnabled('show-tracking') || busy) return;
    busy = true;
    renderRows();
    try {
      await recheckOrders();
    } finally {
      busy = false;
      renderRows();
    }
  });
  get('apply').addEventListener('click', applySelected);
  get('stop').addEventListener('click', () => {
    stop = true;
    get('stop').disabled = true;
  });

  let removeOrderFilters;
  function syncOrderFilters() {
    if (!/^\/orders\/?$/.test(location.pathname)) return;
    if (featureEnabled('show-packing-filters')) {
      removeOrderFilters ??= installOrderPackingFilters();
    } else if (removeOrderFilters) {
      removeOrderFilters();
      removeOrderFilters = undefined;
    }
  }

  const packingId = packingGroupId(location.pathname);
  const syncPacking = packingId ? installPacking(packingId) : undefined;
  const syncCollection = installCollectionButton();
  const syncPricing = installPricing();
  syncPricing();
  const syncPickstream = pickstream ? installPickstream(pickstream) : undefined;
  syncTrackingMenu();
  syncExportButton();
  syncCollection?.();
  syncPickstream?.();
  syncOrderFilters();
  bindFeatureSettings({
    'show-pricing': syncPricing,
    'show-tracking': syncTrackingMenu,
    'show-export': syncExportButton,
    'show-box-codes': syncPickstream,
    'show-pick-quantity': syncPickstream,
    'show-packing-actions': syncPacking,
    'show-shipping-actions': syncPacking,
    'show-order-selection': syncPacking,
    'show-packing-issues': syncPacking,
    'show-packing-filters': syncOrderFilters,
    'show-collection': syncCollection,
    'draggable-launcher': syncLauncher,
  });
  window.addEventListener('pageshow', syncExportButton);
})();
