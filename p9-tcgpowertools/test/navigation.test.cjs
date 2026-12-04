const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isRestrictedNewRoute, restrictNewSidebarItem, makeDraggable } = require('../p9-tcgpowertools.user.js');

test('new sidebar allows Listing and Exports, blocking other sections without restricting legacy URLs', () => {
  for (const path of ['/listing-and-appraisal', '/exports', '/exports/?page=2']) assert.equal(restrictNewSidebarItem(path), false);
  for (const path of ['/pricing-settings', '/stock-pricing', '/orders', '/taxation', '/account', '/future-section']) assert.equal(restrictNewSidebarItem(path), true);
  for (const path of ['/pricing-settings', '/stock-pricing/items', '/orders?paid=true', '/taxation/', '/account', '/inventoryTransactions', '/Orders', '/%6frders', '/orders/%ZZ']) assert.equal(isRestrictedNewRoute(path), true);
  for (const path of ['/listing-and-appraisal', '/exports', '/login', '/orders-other', 'https://app.tcgpowertools.com/orders', 'https://other.example/orders']) assert.equal(isRestrictedNewRoute(path), false);
});

function fixture(stored) {
  const button = new EventTarget();
  button.style = {};
  button.getBoundingClientRect = () => ({ left: parseFloat(button.style.left) || 0, top: parseFloat(button.style.top) || 0, width: 100, height: 40 });
  button.setPointerCapture = id => { button.capture = id; };
  button.hasPointerCapture = id => button.capture === id;
  button.releasePointerCapture = () => { button.capture = null; };
  const events = new EventTarget();
  const size = { width: 600, height: 400 };
  const saved = [];
  const deferred = [];
  makeDraggable(button, { read: () => stored, save: value => saved.push(value), viewport: () => size, events, defer: fn => deferred.push(fn) });
  let activated = 0;
  button.addEventListener('click', () => { activated += 1; });
  const send = (type, props = {}) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { pointerId: 1, button: 0, isPrimary: true, clientX: 10, clientY: 10 }, props);
    button.dispatchEvent(event);
    return event;
  };
  return { button, events, size, saved, send, activated: () => activated, flush: () => deferred.splice(0).forEach(fn => fn()) };
}

test('dragging saves a bounded position and suppresses the release click while normal clicks work', () => {
  const f = fixture();
  f.send('click');
  assert.equal(f.activated(), 1);
  f.send('pointerdown');
  f.send('pointermove', { clientX: 900, clientY: 900 });
  f.send('pointerup');
  assert.deepEqual(f.saved, [{ x: 500, y: 360 }]);
  assert.equal(f.send('click').defaultPrevented, true);
  assert.equal(f.activated(), 1);
  f.flush();
  f.send('click');
  assert.equal(f.activated(), 2);
});

test('small movement, secondary buttons and other pointers do not trigger a drag', () => {
  const f = fixture();
  f.send('pointerdown', { button: 2 });
  f.send('pointermove', { clientX: 200 });
  f.send('pointerup');
  f.send('pointerdown');
  f.send('pointermove', { pointerId: 2, clientX: 200 });
  f.send('pointermove', { clientX: 12, clientY: 12 });
  f.send('pointerup');
  f.send('click');
  assert.equal(f.saved.length, 0);
  assert.equal(f.activated(), 1);
});

test('saved positions and viewport resize keep buttons visible, even with a malformed saved value', () => {
  const f = fixture({ x: 9999, y: -5 });
  assert.equal(f.button.style.left, '500px');
  assert.equal(f.button.style.top, '0px');
  f.size.width = 200;
  f.events.dispatchEvent(new Event('resize'));
  assert.equal(f.button.style.left, '100px');
  const malformed = fixture({ x: 'invalid', y: Infinity });
  assert.equal(malformed.button.style.left, '0px');
});

test('pointer cancellation ends the drag without activating the button', () => {
  const f = fixture();
  f.send('pointerdown');
  f.send('pointermove', { clientX: 100 });
  f.send('pointercancel');
  f.send('click');
  assert.equal(f.activated(), 0);
  f.flush();
  f.send('click');
  assert.equal(f.activated(), 1);
});
