const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  CSV_COLUMNS, parseBoxCode, parseLabelText, extractPdf, planLabels, formatOrderDate,
  splitPostcode, extractAddress, orderToCsvRow, serializeCsv, findTrackingForm, pickingIssues, readGroupOrders, shipOrder,
  addCollectionNotes,
} = require('../p9-manabase.user.js');
const { parseCsv, processCsv } = require('../../royal-mail-csv/royal-mail-csv.user.js');

test('reads dot-delimited Box Codes at the end of Pickstream comments', () => {
  assert.equal(parseBoxCode('Choose Real Tracked Service. DM .C3.'), 'C3');
  assert.equal(parseBoxCode('Choose Real Tracked Service. DM .G5.10. '), 'G5.10');
  assert.equal(parseBoxCode('DM .SHAN.'), 'SHAN');
  assert.equal(parseBoxCode('.C3.'), 'C3');
  assert.equal(parseBoxCode('Better than 2nd class sign for! DM'), '');
  assert.equal(parseBoxCode('Sealed DM K'), '');
  assert.equal(parseBoxCode('DM .C3. followed by more text'), '');
  assert.equal(parseBoxCode(undefined), '');
});

test('reads Click & Drop references with or without a SKU and handles split PDF text', () => {
  const cases = [
    'Customer Ref: 10704 / B01 (6) 9900000004',
    'Customer Ref: 10704 / 9900000004',
    'Customer Ref: 9900000004',
    'Customer Ref: 10704 / 99000\n00004\n20\nx\nB01 (20)',
    'Customer Ref: 10704 / 9900000004\n20× Week-1 A01 (20)',
  ];
  for (const ref of cases) {
    assert.deepEqual(parseLabelText(`R35 A4\nQM\n9000 0004 0GB\n${ref}`, 1), {
      page: 1, orderId: '9900000004', tracking: 'QM900000040GB', error: '',
    });
  }
});

test('keeps tracked, untracked, and ambiguous Royal Mail pages separate', async () => {
  const pages = [
    'QM900000040GB\nCustomer Ref: 9900000004',
    '2nd Class\n00-000 000 0000-AAA BBB CCC\nCustomer Ref: 9900000005',
    'QM900000053GB QM900000068GB\nCustomer Ref: 9900000006',
    'QM900000072GB\nCustomer Ref: 9900000008\nCustomer Ref: unavailable',
    '',
  ];
  let closed = false;
  const pdfjs = { getDocument: () => ({
    promise: Promise.resolve({
      numPages: pages.length,
      getPage: async (page) => ({
        getTextContent: async () => ({ items: pages[page - 1].split('\n').map((str) => ({ str })) }),
        cleanup() {},
      }),
    }),
    destroy: async () => { closed = true; },
  }) };
  const rows = planLabels(await extractPdf(new Uint8Array(), pdfjs));
  assert.equal(rows[0].tracking, 'QM900000040GB');
  assert.equal(rows[0].blocked, '');
  assert.match(rows[1].blocked, /No tracking/);
  assert.match(rows[2].blocked, /Multiple/);
  assert.match(rows[3].blocked, /Multiple/);
  assert.match(rows[4].blocked, /text layer/);
  assert.equal(closed, true);
});

test('deduplicates repeated labels and blocks conflicting order or tracking assignments', () => {
  const one = parseLabelText('QM900000040GB\nCustomer Ref: 9900000004', 1);
  const repeat = { ...one, page: 2 };
  assert.match(planLabels([one, repeat])[1].blocked, /Duplicate/);
  assert.ok(planLabels([one, { ...repeat, tracking: '' }]).every((row) => /Conflicting/.test(row.blocked)));
  assert.ok(planLabels([one, { ...repeat, orderId: '9900000005' }]).every((row) => /shared/.test(row.blocked)));
});

test('exports the Cardmarket calendar day around UTC midnight and daylight saving', () => {
  assert.equal(formatOrderDate('2026-01-16T23:18:15+00:00'), '2026-01-17T00:18:15+0100');
  assert.equal(formatOrderDate('2026-07-07T22:10:00+00:00'), '2026-07-08T00:10:00+0200');
  assert.equal(formatOrderDate(''), '');
});

test('splits rendered street, supplemental address, outward postcode and city', () => {
  const address = [
    ['STRONG', 'Example Customer'], ['BR', ''], ['#text', 'Flat 4'],
    ['BR', ''], ['#text', ' 10 Example Street '], ['BR', ''], ['#text', 'E14 5AB London'],
    ['BR', ''], ['#text', 'GB'],
  ];
  const extracted = extractAddress({ querySelector: () => ({
    childNodes: address.map(([nodeName, textContent]) => ({ nodeName, textContent })),
  }) });
  assert.deepEqual(extracted, {
    shippingAddressName: 'Example Customer',
    shippingAddressStreet: '10 Example Street',
    shippingAddressExtra: 'Flat 4',
    shippingAddressCity: 'London',
    shippingAddressZip: 'E14 5AB',
    shippingAddressCountry: 'GB',
  });
  assert.deepEqual(splitPostcode('Harrow, HA1 2AB', 'GB'), { city: 'Harrow', zip: 'HA1 2AB' });
  assert.deepEqual(splitPostcode('01234 Example Town', 'FR'), { city: 'Example Town', zip: '01234' });
  assert.deepEqual(splitPostcode('1234 AB Amsterdam', 'NL'), { city: 'Amsterdam', zip: '1234 AB' });
  assert.deepEqual(extractAddress({ querySelector: () => null }), {});
});

test('Manabase address lines survive both CSV round trips in TCGPowerTools fields', () => {
  const cases = [
    { lines: ['12 Example Road'], street: '12 Example Road', extra: '' },
    { lines: ['Flat F', '5 Example Crescent'], street: '5 Example Crescent', extra: 'Flat F' },
    { lines: ['Flat 2, Block A', 'Example House', '9 Example Lane'], street: '9 Example Lane', extra: 'Flat 2, Block A, Example House' },
  ];
  const orders = cases.map(({ lines }, index) => {
    const childNodes = ['Example Customer', ...lines, 'E14 5AB London', 'GB']
      .flatMap((textContent) => [{ nodeName: '#text', textContent }, { nodeName: 'BR' }]);
    const root = { querySelector: (selector) => selector === '[data-address-panel] address' ? { childNodes } : null,
      querySelectorAll: () => [] };
    return { ...orderToCsvRow(root, { orderId: String(9900000010 + index), pid: 'A01' }),
      articles: 1, shippingMethod: 'Tracked 48 (Real Tracked Service)' };
  });
  const csv = serializeCsv(orders);
  for (const stage of [csv, processCsv(csv).csv]) {
    const { headers, rows } = parseCsv(stage);
    assert.equal(rows.length, cases.length);
    rows.forEach((row, index) => {
      assert.equal(row[headers.indexOf('shippingAddressStreet')], cases[index].street);
      assert.equal(row[headers.indexOf('shippingAddressExtra')], cases[index].extra);
      assert.equal(row[headers.indexOf('shippingAddressCity')], 'London');
    });
  }
});

test('the minimal Pick Group CSV works with all default Royal Mail processor options', () => {
  const order = orderToCsvRow(
    { querySelector: () => null, querySelectorAll: () => [] },
    { orderId: '9900000004', game: 'Magic', pid: 'B01' },
  );
  const csv = serializeCsv([
    {
      ...order, dateBought: '2026-12-04T10:00:00+0100', issues: '',
      shippingMethod: 'Tracked 48 (Real Tracked Service)', articles: 7,
      shippingAddressName: 'Exámple, "Customer"', shippingAddressStreet: '1 Example Road',
      shippingAddressCity: 'London', shippingAddressZip: 'E14 5AB', shippingAddressCountry: 'GB',
    },
    { idOrder: '9900000005', PID: 'B02', issues: 'Shipping address unavailable' },
  ]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.equal(CSV_COLUMNS.length, 19);
  assert.deepEqual(parseCsv(csv).headers, CSV_COLUMNS);
  assert.equal(parseCsv(csv).rows[0][CSV_COLUMNS.indexOf('shippingAddressName')], 'Exámple, "Customer"');
  const processed = processCsv(csv);
  assert.equal(processed.stats.kept, 1);
  const row = Object.fromEntries(processed.headers.map((column, index) => [column, processed.rows[0][index]]));
  assert.equal(row.new_reference, '9900000004');
  assert.equal(row.temporaryEmail, 'shipment-9900000004@cardmarket.com');
  assert.equal(row.SKU, 'B01 (7)');
  assert.equal(row.serviceCode, 'TRS48');
  assert.equal(row.dateBought, '2026/12/04');
});

test('exports Manabase missing markers and picking notes once per source record', () => {
  const issues = pickingIssues({
    articles: [
      { id: 11, name: 'Sample One', pick_issue: 'missing' },
      { id: 12, name: 'Sample Two', pick_issue: null },
      { id: 13, name: 'Sample Three', pick_issue: 'missing' },
    ],
    picking_notes: [
      { article_id: '11', card: 'Sample One', kind: 'missing', text: '' },
      { article_id: 12, card: 'Sample Two', kind: 'note', text: 'Check foil, "etched"' },
    ],
  });
  assert.deepEqual(issues, ['Sample One — Missing', 'Sample Two — Check foil, "etched"', 'Sample Three — Missing']);
  const root = { querySelector: () => null, querySelectorAll: () => [] };
  const rows = [
    orderToCsvRow(root, { orderId: '9900000004', pid: 'B01', issues }),
    orderToCsvRow(root, { orderId: '9900000005', pid: 'B02', issues: [] }),
  ];
  const parsed = parseCsv(serializeCsv(rows));
  const issueColumn = parsed.headers.indexOf('issues');
  assert.equal(parsed.rows[0][issueColumn], issues.join('\n'));
  assert.equal(parsed.rows[1][issueColumn], '');
  assert.equal(rows[1].validation[0], 'Shipping address unavailable');
});

test('reads Manabase group issue data and paid eligibility keyed by Cardmarket order', async () => {
  const paid = { cm_order_id: 9900000004, status: 'paid', withdrawn: false, articles: [], picking_notes: [] };
  const shipped = {
    cm_order_id: '9900000005', status: 'sent', articles: [{ id: 8, name: 'Test Card', pick_issue: 'missing' }],
    picking_notes: [],
  };
  const request = async (path, options) => {
    assert.equal(path, '/pickstream/groups/111');
    assert.equal(options.headers.Accept, 'application/json');
    return Response.json({ id: 111, orders: [paid, shipped] });
  };
  const orders = await readGroupOrders('111', request);
  assert.deepEqual(orders.get('9900000004'), { paid: true, issues: [] });
  assert.deepEqual(orders.get('9900000005'), { paid: false, issues: ['Test Card — Missing'] });
  await assert.rejects(readGroupOrders('111', async () => Response.json({ id: 112, orders: [] })), /expected Pick Group/);
});

test('adds one Collection note per card line only on the current order and skips existing notes', async () => {
  const order = {
    cm_order_id: 9900000004, can_report_issue: true, withdrawn: false,
    articles: [{ id: 11, count: 3 }, { id: 12, count: 2 }, { id: 13, count: 1 }],
    picking_notes: [
      { article_id: '12', kind: 'note', text: ' collection ' },
      { article_id: 11, kind: 'note', text: 'Check foil' },
      { article_id: 13, kind: 'missing', text: 'Collection' },
    ],
  };
  const other = { cm_order_id: '9900000005', articles: [{ id: 14, count: 1 }], picking_notes: [] };
  const group = { id: 111, orders: [other, order] };
  const originalNotes = [...order.picking_notes];
  const attempts = [];
  const request = async (url, options) => {
    if (url === '/pickstream/groups/111') {
      return Response.json({ ...group, orders: [other, { ...order, articles: [...order.articles].reverse() }] });
    }
    assert.equal(options.method, 'POST');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.headers['X-CSRFToken'], 'example-token');
    assert.match(options.headers['Idempotency-Key'], /^[0-9a-f]{32}$/);
    const id = /^\/pickstream\/articles\/(11|13)\/issues$/.exec(url)?.[1];
    assert.ok(id, `Unexpected note endpoint ${url}`);
    const body = JSON.parse(options.body);
    assert.deepEqual(body, { kind: 'note', text: 'Collection' });
    attempts.push(id);
    order.picking_notes.push({ article_id: id, ...body });
    return Response.json({ pick_issue: 'note' });
  };
  assert.deepEqual(await addCollectionNotes('111', '9900000004', { group, csrf: 'example-token' }, request),
    { added: 2, existing: 1, remaining: 0 });
  assert.deepEqual(order.picking_notes.slice(0, 3), originalNotes);
  assert.deepEqual(attempts, ['11', '13']);
  assert.deepEqual(other.picking_notes, []);
  assert.deepEqual(await addCollectionNotes('111', '9900000004', { group }, () => assert.fail('All notes already exist')),
    { added: 0, existing: 3, remaining: 0 });
});

test('verifies partial saves and retries only the remaining Collection notes with the same request keys', async () => {
  const order = {
    cm_order_id: '9900000004', can_report_issue: true,
    articles: [21, 22, 23, 24].map((id) => ({ id })), picking_notes: [],
  };
  const group = { id: 111, orders: [order] };
  const attempts = [];
  let firstPass = true;
  const request = async (url, options) => {
    if (url === '/pickstream/groups/111') return Response.json(group);
    const id = /^\/pickstream\/articles\/(2[1-4])\/issues$/.exec(url)?.[1];
    assert.ok(id, `Unexpected note endpoint ${url}`);
    attempts.push({ id, key: options.headers['Idempotency-Key'] });
    if (firstPass && id === '22') return new Response(null, { status: 500 });
    order.picking_notes.push({ article_id: id, ...JSON.parse(options.body) });
    if (firstPass && id === '23') throw new TypeError('Response lost after save');
    return Response.json({ pick_issue: 'note' });
  };
  const source = { group, csrf: 'example-token' };
  assert.deepEqual(await addCollectionNotes('111', '9900000004', source, request), { added: 2, existing: 0, remaining: 2 });
  firstPass = false;
  assert.deepEqual(await addCollectionNotes('111', '9900000004', source, request), { added: 2, existing: 2, remaining: 0 });
  assert.deepEqual(attempts.map(({ id }) => id), ['21', '22', '23', '22', '24']);
  assert.equal(attempts[1].key, attempts[3].key);
  assert.equal(new Set(attempts.map(({ key }) => key)).size, 4);
});

test('does not write Collection notes for an unverified or non-editable Pick Group order', async () => {
  const request = () => assert.fail('Unexpected Manabase request');
  const source = {
    group: { id: 111, orders: [{ cm_order_id: '9900000004', withdrawn: true, can_report_issue: true, articles: [{ id: 21 }], picking_notes: [] }] },
    csrf: 'example-token',
  };
  await assert.rejects(addCollectionNotes('112', '9900000004', source, request), /expected Pick Group/);
  await assert.rejects(addCollectionNotes('111', '9900000005', source, request), /identify this order/);
  await assert.rejects(addCollectionNotes('111', '9900000004', source, request), /does not allow picking notes/);
});

test('shipment skips a paid-order transition if the fresh state is shipped or cancelled', async () => {
  const doc = (textContent) => ({ querySelector: () => ({ textContent }) });
  const request = () => assert.fail('Ship cannot be called on these orders');
  assert.deepEqual(await shipOrder('9900000004', async () => doc('Shipped'), request), { state: 'shipped', changed: false });
  assert.deepEqual(await shipOrder('9900000004', async () => doc('Cancelled'), request), { reason: 'The order is no longer paid.' });
});

test('requires the exact tracking-only action and a native CSRF field', () => {
  const input = { value: 'QM 9000 0004 0GB' };
  const form = { method: 'post', querySelector: (selector) => selector.includes('csrf_token') ? { value: 'example-token' } : input };
  const button = (action) => ({ form, getAttribute: () => action });
  const root = { querySelectorAll: () => [
    button('/orders/9900000004/ship'),
    button('https://example.org/orders/9900000004/tracking'),
    button('/orders/9900000004/tracking'),
  ] };
  assert.equal(findTrackingForm(root, '9900000004').current, 'QM900000040GB');
  assert.equal(findTrackingForm(root, '9900000005'), null);
  form.querySelector = (selector) => selector.includes('csrf_token') ? null : input;
  assert.equal(findTrackingForm(root, '9900000004'), null);
});
