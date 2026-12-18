// ==UserScript==
// @name         P9 Manabase
// @namespace    local.p9.manabase
// @version      1.1.11
// @description  Pickstream controls, packing and shipping, collection notes, Royal Mail tracking import, and Pick Group CSV export.
// @homepageURL  https://github.com/DreAmVirGo/P9_TM_self_usage/tree/main/p9-manabase
// @match        https://manabase.co.uk/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @sandbox      raw
// @noframes
// @updateURL    https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-manabase/p9-manabase.user.js
// @downloadURL  https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-manabase/p9-manabase.user.js
// ==/UserScript==

(() => {
  'use strict';

  const VERSION = '1.1.11';
  const ORIGIN = 'https://manabase.co.uk';
  const PDF_BASE = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@5.6.205/build/';
  const FEATURE_SETTINGS = [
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

  function serializeCsv(rows) {
    const escape = (value) => {
      const field = String(value ?? '');
      return /[",\r\n]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field;
    };
    const records = rows.map((row) => CSV_COLUMNS.map((column) => escape(row[column])).join(','));
    return `\uFEFF${[CSV_COLUMNS.join(','), ...records].join('\r\n')}`;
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

  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined') module.exports = {
      CSV_COLUMNS, parseBoxCode, parseLabelText, extractPdf, planLabels, readPickGroup, formatOrderDate,
      splitPostcode, extractAddress, orderToCsvRow, serializeCsv, pickingIssues, readGroupOrders,
      findTrackingForm, saveTracking, shipOrder, addCollectionNotes,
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
  const syncPickstream = pickstream ? installPickstream(pickstream) : undefined;
  syncTrackingMenu();
  syncExportButton();
  syncCollection?.();
  syncPickstream?.();
  syncOrderFilters();
  bindFeatureSettings({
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
