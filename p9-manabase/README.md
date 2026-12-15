# P9 Manabase

[English](README.md) · [中文](README.zh-CN.md)

A Tampermonkey userscript for Pickstream, packing and shipping orders, importing Royal Mail label tracking, and exporting Pick Group orders for the P9 Royal Mail CSV Processor.

## Installation

1. Enable [Tampermonkey](https://www.tampermonkey.net/) and open the [userscript installation link](https://raw.githubusercontent.com/tjx0726/P9_Tampermonkey/main/p9-manabase/p9-manabase.user.js) after publication. To run a local checkout, paste the contents of [p9-manabase.user.js](p9-manabase.user.js) into a new Tampermonkey script and save it.
2. Refresh [Manabase](https://manabase.co.uk/) and click **P9 Manabase**, which starts at the bottom right. Drag the button to move it. The browser remembers its position across pages and tabs.

Current version **1.1.10**. The launcher and dialogs follow Manabase's light and dark themes.

## Settings

Open **P9 Manabase → Settings** to turn individual features on or off. The switches cover tracking import, CSV export, Pickstream box codes and quantity dots, Pack and Unpack controls, Ship controls, order selection, issue badges, Orders packing filters, the Collection button, and launcher dragging.

Features are enabled by default. Each choice is saved separately and applies across tabs in the same browser. Turning off launcher dragging returns the button to the bottom right, and turning it back on restores the saved position.

## Pickstream box codes

In Pickstream, a comment ending in a dot-delimited box code such as `.C3.` or `.G5.10.` adds a gold badge immediately after the language flag in the card's info overlay.

**Settings → Show box codes in Pickstream** is enabled by default. Changes apply immediately and are remembered across pages and tabs.

The **✓ Pick** button shows one dot for each copy on the card line.

## Pick Group CSV export

1. Click **Export CSV** next to **Open in Pickstream** in **Pickstream manager**, or immediately to the left of **Open Pickstream** on the group's packing page. Both buttons export the same file for the group.
2. Open the downloaded file in **P9 Royal Mail CSV Processor**. [English](../royal-mail-csv/README.md) · [中文](../royal-mail-csv/README.zh-CN.md)

**Settings → Show Export CSV button on Pick Groups** is enabled by default and changes the page immediately.

The export retains the 19 source columns used by the processor and the Click & Drop field mapping. PIDs use the displayed group name and the order's position in the group, with at least two digits. The first order in group B has PID `B01`.

| Use | CSV columns |
| --- | --- |
| Order reference, label SKU and filtering | `idOrder`, `PID`, `articles`, `issues` |
| Dispatch | `dateBought`, `shippingMethod` |
| Shipping address | `shippingAddressName`, `shippingAddressExtra`, `shippingAddressStreet`, `shippingAddressCity`, `shippingAddressZip`, `shippingAddressCountry` |
| Existing Click & Drop mapping | `phone`, `temporaryEmail`, `articleCategories`, `articleValue`, `totalValue`, `currencyCode`, `note` |

Manabase displays the extra address above the street. The last address line before the city and postcode goes into `shippingAddressStreet`. Any preceding address lines go into `shippingAddressExtra`, which stays blank for a single-line address.

The export generates `temporaryEmail` as `shipment-{idOrder}@cardmarket.com` for the Click & Drop **Email** field. Phone and shipping instructions are blank. The product category is populated for identifiable Magic singles. The export maps the **UK Signed Large Letter (1st Class Signed For) (Online)** label to the corresponding Signed For name recognised by the processor.

The CSV includes every order in the group. The `issues` column contains Manabase picking notes and missing-card flags, with one entry per line and a blank value for unflagged orders. The processor's default **Remove orders with issues** option filters flagged rows. The export also shows a separate warning for missing shipping fields.

## Packing and shipping

- **Pack Orders**, **Unpack Orders**, and **Ship Orders** appear next to **Open Pickstream**. Tick one or more checkboxes to show **Selected** and act on eligible checked orders. **All Orders** covers the group. **No-issue Orders** is available when the group has picking issues and skips those orders. Bulk unpacking clears packed status for the chosen orders in this browser.
- **Ship Orders** includes eligible unpacked orders. The confirmation dialog warns that the operation forces an irreversible shipment update on Cardmarket.
- Use **Pack** or **Unpack** next to an individual order's status. Packed status is saved in the browser profile and shared across its tabs.
- On **Orders**, **Unpacked** shows paid, unpacked orders and **Packed** shows paid, packed orders. Both tabs use the status saved in the current browser and apply the existing order search filters before paginating the results.
- **Ship** becomes available for packed orders with a native shipping action. Confirming shipment uses Manabase to update Cardmarket, then verifies the order status. Shipping is irreversible.
- The fixed-width badge beside **Ship** shows the number of picking issues in red as **Issue: N**, or **No Issue** in grey when the order has none. When the issue count is visible, it replaces the duplicate **Picking notes** badge in the order summary. Expand the order to read its notes.

On an order detail page, click **Collection** to the right of **Mark as shipped**. The button adds a Manabase Pickstream note reading `Collection` to each card line in the order's Pick Group. It skips lines that already have the note. If some saves fail, click **Collection** again to retry the remaining lines.

These notes appear in Pickstream and in the CSV `issues` column. **Settings → Show Collection button on order details** controls the button.

[Packing, unpacking, and shipping icons by Icons8](https://icons8.com/).

## Royal Mail tracking import

1. Open **P9 Manabase → Add Tracking Number** and choose a Royal Mail shipping-label PDF with a text layer.
2. Review the Cardmarket order ID, PDF tracking and current tracking, then select the orders to update. Identical values and untracked labels are skipped. Enable **Allow overwriting different tracking numbers** to replace a different value.
3. Click **Add tracking to N selected orders**. Each save uses Manabase's **Save tracking** action and is followed by a fresh read of the order. If a save cannot be confirmed, use **Reload Orders and Recheck** to review the current values.

The browser reads the PDF locally using a pinned PDF.js version loaded from jsDelivr. Import uses the print label's **Customer Ref** as the Cardmarket order number.

```mermaid
flowchart TD
    A[Export a Pick Group] --> B[Process the CSV and generate Royal Mail labels]
    B --> C[Choose the label PDF in P9 Manabase]
    C --> D[Review and select matching Cardmarket orders]
    D --> E[Save tracking and verify the order]
```

## Local checks

```sh
npm run check
npm test
```
