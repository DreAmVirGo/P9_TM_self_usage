# CHANGELOG

Versions are tracked separately for each userscript. Update checks use the `@version` in the userscript header.

## 2026-12-18

### P9 Manabase — 1.3.0

- Read Cardmarket offers in a user-confirmed product tab. Verify filters and pagination, split capped results by country or seller type, and reject incomplete or overlapping groups. Skip percentiles and cheapest-share means on full 15-row Manabase samples.
- Support PowerTools-style percentiles and zero-foil minimums, optional English and EX matching, distinct seller thresholds, self-exclusion and game-specific pricing profile bundles.
- Flag large price drops, spread between comparison inputs and missing special rarity minimums. Export reference prices, ranks, sample counts and seller depth with the pricing review CSV.

### P9 Manabase — 1.2.0

- Add **P9 Pricing** to Listing Studio and Stock. Build independent seller groups with exclusions, price by rank, percentile or the mean of the lowest offers, and combine two or more strategies and Cardmarket indicators with nested comparisons or ordered fallbacks.
- Set separate regular and foil minimums by rarity, choose a different foil strategy, and apply optional condition adjustments, offsets and rounding. Import and export pricing profiles and load larger offer snapshots locally.
- Preview each calculation, mark limited market samples, export a price review CSV and verify writes against fresh rows. Live listings require native editing access and explicit confirmation.

### P9 Manabase — 1.1.11

- Bring upstream Pickstream, packing, shipping, tracking, collection notes and order export into this fork. Keep the script identity and point installation and updates to the fork.

### P9 Royal Mail CSV Processor — 1.1.6

- Merge the upstream Click & Drop address mapping checks and Manabase CSV support, retaining the fork's automatic update links.

## 2026-12-15

### P9 Manabase — 1.1.10

- Export the street and optional extra address in the same fields as TCGPowerTools for both single-line and multi-line addresses.

### P9 Royal Mail CSV Processor — 1.1.5 (upstream)

- Check the Street and Extra mappings when submitting a Click & Drop order import. Pause the import if either source column is mapped incorrectly or left unmapped.

## 2026-12-10

### P9 Manabase — 1.1.9

- Enable **Collection** on order details. Add a Manabase picking note to each card line in the order's Pick Group, skip existing `Collection` notes, and verify saved notes so interrupted batches can be retried.

### P9 Manabase — 1.1.8

- Hide the duplicate **Picking notes** badge whenever the order summary shows its issue count.
- Add a configurable **Collection** button beside **Mark as shipped**. It is disabled pending a Manabase-only order note action.

### P9 Manabase — 1.1.7

- Add persistent Settings switches for each independent feature, including separate packing and shipping controls.

### P9 Manabase — 1.1.6

- Add **Unpacked** and **Packed** tabs to **Orders** using the browser's packed status for paid orders.

### P9 Manabase — 1.1.5

- Make the floating launcher draggable and remember its position across pages and tabs in the same browser.

### P9 Manabase — 1.1.4

- Add the existing Pick Group **Export CSV** action to the packing page, immediately before **Open Pickstream**.

### P9 Manabase — 1.1.3

- Show an aligned, fixed-width picking issue badge beside each order's shipping controls.

### P9 Manabase — 1.1.2

- Add order checkboxes and a **Selected** scope for **Pack Orders**, **Unpack Orders**, and **Ship Orders** on the packing page.
- Add bulk unpacking to clear the browser-local packed status for eligible orders.

### P9 Manabase — 1.1.1

- Let **Mark Orders Shipped** include eligible unpacked orders and warn that confirming forces an irreversible shipment update on Cardmarket.

### P9 Manabase — 1.1.0

- Export Manabase picking notes and missing-card flags in the Pick Group CSV's `issues` column.
- Show a quantity dot for each copy on the Pickstream **Pick** button.
- Add row and batch packing and shipping controls, with browser-local packed status, issue-based bulk selection, and Cardmarket shipment verification.

## 2026-12-05

### P9 Manabase — 1.0.4

- Add a default-on **Show box codes in Pickstream** setting that takes effect immediately and syncs across tabs.

### P9 Manabase — 1.0.3

- Display box codes from dot-delimited Pickstream comments as gold badges next to the card's language flag.

### P9 Manabase — 1.0.2

- Match the launcher, dialogs, controls, and status colours to Manabase's light and dark themes.

### P9 Manabase — 1.0.1

- Generate the Cardmarket relay address `shipment-{idOrder}@cardmarket.com` in the `temporaryEmail` export column for Click & Drop.

## 2026-12-04

### P9 Manabase — 1.0.0

- Add a bottom-right launcher for Royal Mail PDF tracking import and the Pick Group export setting.
- Match label tracking by Cardmarket order number, preview changes, and verify each save through Manabase's tracking action.
- Export the 19 source columns used by the Royal Mail CSV Processor and Click & Drop mapping, with PIDs based on group name and order position.

### P9 TCGPowerTools — 1.4.0

- Restrict the new-app sidebar to Listing & Appraisal and Exports, dimming other entries and blocking mouse, middle-click and keyboard activation before native navigation. Reapply after SPA rerenders without restricting legacy navigation.
- Return directly opened restricted new-app URLs and their subpaths to the new-app homepage. Guard Navigation API, SPA history updates and browser-history restoration while preserving allowed/authentication routes and legacy access.
- Add a draggable Switch to New / Switch to Legacy button opening the other domain's homepage. Make the existing launcher draggable too, save each position, clamp to the viewport and suppress clicks after dragging. Disable switching while plugin work is active.
- Add navigation/drag regressions and validate both directions, restricted/allowed links and position persistence in a separate Tabbit tab. Preserve existing tracking, shipping, stock and redirect behavior.

### P9 Royal Mail CSV Processor — 1.1.5

- Move installation, homepage and automatic update URLs to DreAmVirGo/P9_TM_self_usage. Preserve script identity and processing rules for in-place upgrades.

### P9 TCGPowerTools — 1.3.3

- Move homepage and update/download URLs to this fork. Keep existing identity, preferences, runtime guards and order/stock behavior. Update bilingual installation guides with a manual source-switch checklist and upstream merge guidance.

### P9 TCGPowerTools — migration endpoints 1.2.2 and 1.2.4

- Redirect both retained migration copies to this fork's canonical plugin, increasing metadata/runtime versions without changing their implementations. Correct fork migration guidance; upstream installations do not switch sources automatically. Retain historical upstream attribution below.

## 2026-12-03

### P9 TCGPowerTools — 1.3.2

- Add the default-on **Show sortable Shipping column** option to Settings. Apply changes immediately, save and synchronize the preference across tabs, and restore the native table when disabled. Return an active Shipping sort to the native Paid date action.
- Cycle the Shipping header through displayed-name A–Z, displayed-name Z–A, and **Fastest first**, showing the active mode in the header. Speed sorting follows `SD → 24 → 1st → 48 → 2nd`, with other services afterward and missing methods last.
- Preserve full-dataset sorting, native date controls, filters, selection, and row actions. Add regression coverage for the three-mode cycle, nested JSX paths, live setting changes, saved preferences, and native-column restoration.

### P9 TCGPowerTools — 1.3.0

- Add a sortable Shipping column to the legacy order lists, including views where the site hides its native shipping column.
- Display Special Delivery as `SD`, Tracked 24 as `24`, Tracked 48 as `48`, First Class as `1st`, and Second Class as `2nd`. Keep full names in tooltips and retain other service names.
- Sort the entire filtered dataset by shipping-service group in either direction through the native virtualized table. Preserve native date sorting, filters, selection, and row actions.
- Add regression coverage for service variants, full-dataset sorting, existing-column reuse, and table scoping. The new domain continues to provide the launcher and Settings only.

### P9 TCGPowerTools — 1.2.5

- Keep valid untracked labels as normal `No tracking number` skips when the current account's order list does not contain the order. Continue validating tracked-order matches and known PID conflicts.
- Add a regression for untracked labels absent from the account's order list, as observed during browser validation.

### P9 TCGPowerTools — 1.2.4

- Recognize labels without a tracking number as normal untracked labels while retaining their PID and Cardmarket order ID.
- Display `No tracking number`, skip these rows without error styling, and count them separately from labels requiring review.
- Never select or submit untracked labels, even with overwrite enabled. Reject empty tracking in the save helper and exclude blank values from shared-tracking conflict checks.
- Add mixed-label, page-isolation, conflict, and empty-write regressions plus an optional real mixed-PDF integration check.

### royal-mail-csv — 1.1.4

- Use the `Letter` format for first- and second-class Signed For, including the second-class Online name. Use `BPR1` and `BPR2` for the respective Signed For services.

### royal-mail-csv — 1.1.3

- Recognise `UK Standard Large Letter (2nd Class) (Online)` as `BPL2` and apply the existing Second Class size and weight rules based on article count.
- Convert `dateBought` to `YYYY/MM/DD` for the Click & Drop `YYYYMMDD` import setting. Preserve the source calendar date.

## 2026-11-19

### TCG PowerTools - Stay on Legacy App — 1.2.3 migration (deprecated)

- Replace the old 1.0.x update endpoint with a complete P9 TCGPowerTools 1.2.3 migration copy, adopting the canonical name, namespace, and update/download URLs at the owner's request.
- Preserve the old path for installed scripts while routing subsequent updates to the maintained plugin. The original repository's existing 1.0.2 bridge remains available for older installations.
- Mark the standalone script deprecated and disable its installation links in both README languages; document extension-controlled confirmations, update settings, and existing-copy handling.
- Add regression checks for migration metadata, standalone full-plugin initialization, and duplicate-hook prevention in either load order.

### P9 TCGPowerTools — 1.2.3

- Remove the introductory helper text from the menu and Settings views.

### P9 TCGPowerTools — 1.2.2

- Remove the recurring 1.5-second page task. Navigation and native DOM updates now synchronize the stock cooldown control without polling or changing launcher visibility.
- Display the installed version in the menu to help identify outdated or duplicate installations.
- Add mounted-interface regressions for menus on both domains, reopening after a stock refresh, and cooldown synchronization during SPA navigation.

### P9 TCGPowerTools — 1.2.1

- Rename the canonical folder, userscript, package, test imports, and documented paths to `p9-tcgpowertools` / `p9-tcgpowertools.user.js`.
- Point installation links, homepage, update URL, and download URL to the new canonical path; synchronize both README languages and related guides.
- Retain a complete 1.2.1 migration copy at the former Raw URL so existing installations can move to the new update source without changing script identity or saved preferences.
- Preserve all stock, tracking, redirect, and domain behavior from 1.2.0.

### P9 TCGPowerTools — 1.2.0

- Rename the tracking tool to P9 TCGPowerTools at the owner's request, keeping its namespace and Raw update paths stable.
- Add an opt-in setting that unlocks the legacy native Refresh Stock control during its browser cooldown, plus a manual Force Refresh Stock menu action. Both use the native callback once and preserve the site's loading, local-edit confirmation, errors, and inventory updates.
- Merge Stay on Legacy App as a default-on preference registered at document-start.
- Match the new domain for the launcher and Settings only. Stock/tracking actions and native order hooks remain disabled there.
- Share preferences between legacy and new-domain tabs with Tampermonkey storage and live change listeners; migrate existing local preferences.
- Add regression coverage for cross-domain preferences, native disabled/aria-disabled controls, userscript isolation, inaccessible third-party exports, single-flight refresh, and standalone-blocker coexistence.

### tcgpowertools-block-redirect — 1.0.3

- Retain the old script and update URL for compatibility, but defer to P9 TCGPowerTools when the merged plugin is present so its setting can disable redirect protection.
- Direct new installations to the merged plugin; existing standalone installations still work independently.

### royal-mail-csv — 1.1.2

- Identify TCGPowerTools as the CSV export source in both README languages, the userscript description, package metadata, and the interface subtitle.
- Synchronize the userscript, package, and documented versions at 1.1.2 so existing installations can receive the wording correction through automatic updates.
- Preserve CSV processing rules, Cardmarket order-reference terminology, script identity, and update URLs.

### P9 TCGPowerTools — 1.1.2

- Added the verified tracking tool in its own script directory, with an English menu, PDF upload preview, batch tracking saves, and automatic refresh settings for native order actions.
- Support both the original combined reference and the split reference/SKU format, including the `20x PID (quantity)` prefix.
- Preserve the script name and namespace, and point the homepage and update URLs to this repository's `main` branch. Local copies without an update source need a one-time installation through the new link.
- Added independent English and Chinese guides, 27 unit checks using fictional data, and two PDF integration checks that use private local files.
- Kept actual shipping labels, order records, screenshots, and account-specific test PDF generators out of the repository.

### tcgpowertools-block-redirect — 1.0.2

- Added the script from `tjx0726/tcgpowertools-block-redirect` in its own script folder.
- Point the homepage, `@updateURL`, and `@downloadURL` to the new location in `P9_Tampermonkey`.
- Increased the version from 1.0.1 to 1.0.2, preserving the name, namespace, execution scope, and redirect-blocking logic.
- Retained the identical 1.0.2 migration script at the old repository's original path so existing installations switch to the new repository after updating.
- Documented installation, migration requirements, and retention of the old URL. Manually installed copies without an update source need a one-time installation of the new version.

### royal-mail-csv — 1.1.1

- First published in the public `tjx0726/P9_Tampermonkey` repository, based on the completed local version 1.1.0.
- Added `@updateURL`, `@downloadURL`, and a script homepage link pointing to this repository's `main` branch.
- Preserve the existing script name and namespace to support updates to existing installations.
- Preserve the 1.1.0 processing logic: use the Cardmarket `idOrder` as the order reference and `PID (articles)` as the SKU, retaining the existing filtering, address cleanup, and shipping service mappings.
- Included the existing 41 regression tests and a fictional CSV fixture.
- Added a repository overview, installation links, automatic update instructions, and independent script documentation.
