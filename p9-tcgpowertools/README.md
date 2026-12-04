# P9 TCGPowerTools

[English](README.md) · [中文](README.zh-CN.md)

An English Tampermonkey interface for TCG PowerTools. On the legacy app it imports tracking from Royal Mail PDFs, adds a sortable shipping column, refreshes orders after native saves, and optionally unlocks stock refresh during cooldown. Legacy redirect protection is included and enabled by default.

| Domain | Available features |
| --- | --- |
| `app.tcgpowertools.com` | Tracking import, sortable shipping column, stock cooldown control, native order refresh, and legacy redirect protection |
| `new.tcgpowertools.com` | Draggable launcher, version switch and shared Settings; only Listing & Appraisal and Exports sidebar entries enabled; stock and tracking actions disabled |

## Installation and updates

1. Install and enable [Tampermonkey](https://www.tampermonkey.net/).
2. Open [Install script](https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-tcgpowertools/p9-tcgpowertools.user.js) and confirm installation or update.
3. Reload either supported domain and click **P9 TCGPowerTools** at the bottom right.

Current version: **1.4.0**. The canonical folder is `p9-tcgpowertools`, the userscript is `p9-tcgpowertools.user.js`, and the package is `p9-tcgpowertools`. The script name and namespace are unchanged; homepage and update URLs now use the new directory. The former Raw URL retains a complete 1.2.2 migration copy so existing installations move to the new update URL. The separate **TCG PowerTools - Stay on Legacy App** script is deprecated; its old update URL now migrates existing installations to this plugin through a complete 1.2.4 copy. Tampermonkey may ask to confirm source or permission changes. Keep one merged plugin enabled if it is already installed, and disable any remaining older tracking copy. A pasted or local copy without an update source needs a one-time installation through the link above. Future checks use `main` and follow Tampermonkey settings.

## New-app sidebar and draggable buttons

- On the new app, only **Listing & Appraisal** and **Exports** sidebar entries remain enabled. Price Settings, My Inventory, Orders, Taxation and other sidebar entries are dimmed and blocked for clicks, middle clicks and Enter/Space activation, including after SPA rerenders. Direct new-app URLs for `/pricing-settings`, `/stock-pricing`, `/orders`, `/taxation`, `/account` and `/inventoryTransactions` (including subpaths) return to `https://new.tcgpowertools.com/`. The guard covers initial loading, Navigation API transitions, SPA history updates, and browser-history restoration. It is a browser navigation guard, not server access control. Legacy navigation and new-app home, Listing, Exports and authentication routes remain available.
- **Switch to New / Switch to Legacy** opens the other domain's homepage in the current tab: `https://new.tcgpowertools.com/` or `https://app.tcgpowertools.com/`. It does not copy paths, query parameters or login tokens, or save unsaved site edits. Switching is disabled while the plugin reads/saves a batch or refreshes stock.
- Both the switch and the original **P9 TCGPowerTools** launcher support mouse/touch dragging. Movement of at least 6 pixels counts as a drag; release does not activate the button. Ordinary clicks retain their actions.
- Each button saves its position independently in Tampermonkey storage, shared across both domains in that browser installation; fallback localStorage is per-domain. Buttons are clamped into view on resize. Saving a position does not move buttons in other already-open tabs.

## Menu and use

- **Add Tracking Number** opens the PDF import view.
- **Placeholder** is disabled and reserved for a future feature.
- **Force Refresh Stock** invokes the site's original stock refresh once on the legacy **Your Stock** page, even during cooldown. On another legacy page it explains where to open the action.
- **Settings** contains shared redirect, cooldown, order-refresh, and Shipping-column preferences.

The menu shows the installed script version. Opening it does not request orders or stock. Page navigation and native DOM updates synchronize the cooldown control; the plugin has no recurring page task. Only starting **Force Refresh Stock** closes the plugin window to make room for the site's loading or confirmation dialog.

Choose a shipping label PDF, review the PID, Cardmarket order ID, PDF tracking, current tracking, and match result, then select the required orders. Enable **Allow overwriting different tracking numbers** when replacing an existing value. Identical values are skipped. **Add tracking to N selected orders** saves selected orders sequentially and verifies the server records.

**Back to Menu** preserves the PDF preview. Navigation and closing are disabled while a PDF is loading or a batch is being saved.

```mermaid
flowchart TD
    A[Choose a label PDF] --> B[Extract reference, SKU and tracking per page]
    B --> C[Match Cardmarket ID and PID]
    C --> D[Review and select eligible orders]
    D --> E[Save tracking through native actions]
    E --> F[Read back saved records and refresh the list]
```

PDFs are read locally. Mozilla PDF.js 5.6.205 and its worker are loaded on demand from jsDelivr; the PDF is not uploaded to that CDN. Saving sends selected order IDs and tracking numbers to the current TCG PowerTools account.

## Order table

The legacy Orders page includes a sortable **Shipping** column in each order list. **Settings → Show sortable Shipping column** is enabled by default. Turning it off immediately restores the native table; an active Shipping sort returns to the native Paid date sort. Hover over a value to see the full shipping method.

| Shipping method | Display |
| --- | --- |
| Special Delivery | **SD** |
| Tracked 24 | **24** |
| Tracked 48 | **48** |
| First Class / 1st Class, including Signed For | **1st** |
| Second Class / 2nd Class, including Signed For | **2nd** |

Other services retain their names; missing methods show `—` and remain last in every mode. Click **Shipping** to cycle **A–Z**, **Z–A**, and **Fastest first**; the header shows the active mode. Text sorting uses the displayed labels in natural text order. Speed sorting follows **SD → 24 → 1st → 48 → 2nd**, followed by other services. Sorting covers all filtered orders, including rows outside the visible viewport. The native Paid date, Sent date, and Buyer sort controls remain available.

The adapter extends the existing React virtualized table and reuses a native shipping column when present. It preserves the site's filters, selections, and row actions. This feature changes the browser display and does not send order updates.

## Settings

| Setting | Default | Behavior |
| --- | --- | --- |
| **Stay on Legacy App** | On | Cancel cancelable navigation from the legacy app to the new app's exact `/login-redirect` path. Other destinations remain available. |
| **Allow stock refresh during cooldown** | Off | Unlock the original **Refresh Stock** control on the legacy **Your Stock** page while its local one-hour timer is active. Turning it off restores native disabled state. |
| **Automatically refresh the order list after native tracking, packed, or sent changes** | On | Reload orders after successful native saves without resetting workflow, filters, or search. |
| **Show sortable Shipping column** | On | Enhance legacy order lists with abbreviated shipping methods and name/speed sorting. Changes apply immediately without a page reload. Turning it off restores the native table and returns an active Shipping sort to Paid date. |

Preferences are stored with Tampermonkey's `GM_getValue`/`GM_setValue` and synchronized between open legacy and new-domain tabs. You can change **Stay on Legacy App** and **Show sortable Shipping column** on the new domain and they take effect on the legacy domain immediately. Existing local preferences are migrated; local storage is a fallback when userscript storage is unavailable. Preferences do not transfer to another browser installation.

The cooldown switch and manual menu action call the native button's existing React event handler once, preserving the site's stock hydration, local-edit confirmation, loading view, and errors. There is no polling refresh schedule or automatic retry. A successful request does not establish that Cardmarket generated a new export instead of reusing cached data. The button adapter supports both disabled buttons and `aria-disabled` menuitems; if the site's event binding changes, it fails closed.

The script observes successful native XHR/fetch saves, reads `GET /api/user/order`, and updates the existing Zustand store through its public interface. The selected workflow, filters, and search remain in place.

## Matching and saving

All identifiers below are fictional examples.

- One label per page is supported. The original combined reference, `Customer Ref: 90001 / A17 (20) 9900000017`, remains compatible.
- The split format reads the Cardmarket ID from `Customer Ref: 90001 / 9900000017` (or the bare order ID) and the PID from the separate SKU, `A17 (20)`. Royal Mail's prefix, such as `20x A17 (20)`, is kept separate from the order ID. A printed `SKU` heading is optional; PDF field paint order does not affect pairing.
- Missing SKU data, conflicting PID/quantity tokens, or multiple reference headings block the label. Fields are never paired across pages.
- Tracking such as `QM 9000 0001 9GB` is normalized to `QM900000019GB`. Identifiers remain strings, including leading zeros in PIDs.
- Labels without tracking retain their PID and Cardmarket ID and show **No tracking number**. Untracked rows are normal skips even when the account order list does not contain the order. They are counted under **No tracking** and cannot be selected or submitted, including with overwrite enabled. Blank tracking never clears an existing value or creates a shared-tracking conflict. Other reference, SKU, or order-matching problems still require review.
- The Cardmarket ID must match exactly one order, and its `pt.picking.pickingId` must match the PDF PID. A recycled PID is never the only lookup key.
- Missing orders or required reference/SKU fields, PID mismatches, scans without a text layer, ambiguous pages, conflicting labels, and tracking shared across different orders are blocked. Identical duplicate labels are skipped after the first occurrence.
- Selected orders are rechecked before saving. Rows whose tracking changed after the preview are skipped for review.

Saving follows the native tracking dialog's two requests:

1. `PUT /api/user/order/setTrackingNumber` with `{ idOrder, trackingNumber }`.
2. `PUT /api/user/order/changeOrderProp` with `{ idOrder, prop: "trackingNumber", value }`.

The first response must confirm the exact order ID and tracking before the local property is updated. A final GET must confirm the saved local tracking. Failed, partial, or uncertain writes stop the batch and are not automatically retried. Importing tracking does not change packed or sent statuses.

The Cardmarket cache can retain old tracking after a successful save. The script verifies the upstream response and local record separately, then displays the saved local value. It does not rewrite the server's Cardmarket cache.

The already-loaded webpack store is discovered without fixed module IDs or React fibers. A site architecture change may require an adapter update; saving stops before any write if the store cannot be found.

## Validation

```sh
npm run check
npm test
```

The suite has 76 dependency-free checks and three optional PDF integration checks. It covers both reference formats, matching and safe saves, native order refresh, default redirect protection, cross-domain preferences, cooldown unlock/restoration, native single-flight refresh, userscript isolation, inaccessible third-party exports, and deprecated-blocker migration and copy coexistence. Mounted-interface checks cover opening menus on supported routes, reopening after stock refresh, and synchronizing cooldown controls during SPA navigation without polling. Mixed-label regressions cover page isolation, normal untracked skips, preserved existing tracking, genuine conflicts, and rejecting empty writes. Shipping-column checks cover abbreviation variants, the three-mode sort cycle, the requested speed order, full-dataset virtualization, native callbacks, existing-column reuse, and excluding article grids. Setting checks cover default-on behavior, immediate native-table and sort restoration, preserved selection/filters, saved preferences, and cross-tab synchronization.

Real PDFs and independently checked expected records stay outside this public repository. Each expectations file is a JSON array of `{ page, orderCode, cardmarketOrderId, trackingNumber, error }`. Supply all three PDFs and their private expectation files to run all 79 checks:

```sh
LABEL_PDF='/private/path/combined-label.pdf' LABEL_EXPECTATIONS='/private/path/combined-expected.json' SPLIT_LABEL_PDF='/private/path/split-label.pdf' SPLIT_LABEL_EXPECTATIONS='/private/path/split-expected.json' MIXED_LABEL_PDF='/private/path/mixed-labels.pdf' MIXED_LABEL_EXPECTATIONS='/private/path/mixed-expected.json' PDFJS_MODULE='/absolute/path/to/pdfjs-dist/legacy/build/pdf.mjs' npm test
```

Without the corresponding PDF variable, that integration check is skipped. The public unit tests contain fictional identifiers; actual labels, account records, screenshots, and account-specific fixture generators are excluded.

On 2026-11-19, both the original five-page export and a newly generated split-format Royal Mail label passed local PDF.js extraction. Tabbit and Tampermonkey browser uploads verified the English menu and extracted fields. Earlier five-order save/readback tests restored the original tracking afterward. Packed/sent refresh was checked with simulated requests without changing shipping statuses.

On 2026-12-04, fork version 1.4.0 was temporarily loaded in a separate Tabbit tab. Click, middle-click, keyboard and outer-link activation of restricted entries were blocked; Listing/Exports worked; both buttons dragged without activation and restored their positions on reload; switching between both domains passed. Cold-opening all six restricted URLs and SPA pushState/replaceState returned home, while legacy Orders remained accessible. No order or stock changes were submitted.

## Disable

Disable or remove this script in Tampermonkey and reload the page to remove its interface and refresh hooks.

References: [Mozilla PDF.js](https://mozilla.github.io/pdf.js/examples/), [Tampermonkey documentation](https://www.tampermonkey.net/documentation.php).
