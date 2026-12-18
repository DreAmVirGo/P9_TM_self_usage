# P9 Manabase

[English](README.md) · [中文](README.zh-CN.md)

A Tampermonkey userscript for pricing in Listing Studio and Stock, Pickstream, packing and shipping, importing Royal Mail tracking, and exporting Pick Group orders for the P9 Royal Mail CSV Processor.

## Installation

1. Enable [Tampermonkey](https://www.tampermonkey.net/) and open the [userscript installation link](https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-manabase/p9-manabase.user.js). To run a local checkout, paste the contents of [p9-manabase.user.js](p9-manabase.user.js) into a new Tampermonkey script and save it.
2. Refresh [Manabase](https://manabase.co.uk/) and click **P9 Manabase**, which starts at the bottom right. Drag the button to move it. The browser remembers its position across pages and tabs.

Current version **1.2.0**. The launcher and dialogs follow Manabase's light and dark themes.

## Settings

Open **P9 Manabase → Settings** to turn individual features on or off. The switches cover P9 Pricing, tracking import, CSV export, Pickstream box codes and quantity dots, Pack and Unpack controls, Ship controls, order selection, issue badges, Orders packing filters, the Collection button, and launcher dragging.

Features are enabled by default. Each choice is saved separately and applies across tabs in the same browser. Turning off launcher dragging returns the button to the bottom right, and turning it back on restores the saved position.

## P9 Pricing

Open **P9 Pricing** in [Listing Studio](https://manabase.co.uk/listing/) or [Stock](https://manabase.co.uk/stock/) under **Singles**. You can also use **P9 Manabase → Pricing · 批量定价**. The pricing panel uses Chinese labels. It runs independently of the native Autoprice button.

1. In **竞争对手** (competitors), set countries, seller type, minimum rating, completed sales and offer quantity. Each group has its own **本组黑名单**. Enter complete usernames separated by commas or line breaks. Matching ignores case. Choose exact condition or the same condition or better. Optionally count only the cheapest offer from each seller.
2. In **定价策略** (strategies), choose a seller group, a Cardmarket guide figure, or a combination. A group can feed several rules. Duplicate a rule with **复制** to try a different price without changing the original.
3. In **最低价** (minimums), enter **Regular** and **Foil** amounts per rarity. Add custom names as they appear in Manabase. Blank cells inherit **Other** in the same column. The starting values come from the current game's Manabase minimums where available. Use **保存设置** to save the browser's pricing profile.
4. In **批量定价** (batch pricing), select the scope and strategy. Foils can use a separate strategy. Tick a few cards and choose **预览**. Expand **定价依据** to see the matched offer, sample size, arithmetic, guide source and final minimum. Use **导出核价 CSV** to download all pages of the filtered results, including unticked rows, individual rule prices and warnings.
5. Tick the changes you want, choose **核对改价**, check the total and choose **确认写入**. A header checkbox selects all eligible rows in the current filter across pages. Listing Studio writes update unpublished draft prices only. Publish separately in Manabase.

### Strategy examples

The initial **Listing Strategy** chooses the larger of two results. The first uses UK professional sellers including Powersellers with at least 2,000 sales and a Very good or better rating, at P15 minus 0.02. The second uses UK sellers with at least an Average rating and no minimum sales count, at P20 minus 0.02. The public examples have empty exclusion lists.

| Goal | Settings |
| --- | --- |
| Price two pence below the UK professional P20 | Select the professional group, **从低到高的百分位**, position `20`, multiplier `100`, adjustment `-0.02` and rounding `£0.01` in a GBP profile. |
| Compare four prices | Choose **组合多个策略或 CM 参考价**, then **MAX** and tick both seller rules, **120% Trend** and **CM AVG 7**. |
| Use an alternative only when the main strategy has no price | Choose **按顺序取首个有效价**, tick the main rule and the alternatives, then use the arrows to set their priority. Rows using a backup require manual selection. |

Prices are sorted from low to high after filtering. P20 takes the third offer out of 12 because the rank rounds up. P0 takes the cheapest. **最低前 N% 的均价** at 20 averages the cheapest three of those 12. **第 N 低价** uses the last available offer if fewer than N match. Set the minimum match count to N to skip short samples.

Combinations accept two or more distinct inputs, including other combinations, **Trend**, **Lowest**, **Average**, **AVG 1**, **AVG 7** and **AVG 30**. Use MAX, MIN, median, mean, percentile or ordered fallback. Cycles are rejected. By default a comparison skips a card if any required input is absent. Untick **要求所有输入都有报价** to use available inputs. Missing prices never become zero or a minimum-only listing.

Each rule applies its percentage, optional condition factor, fixed adjustment and rounding in that order. The final result gets the rarity and finish minimum once, with a minimum of 0.02 in the account currency. A known printing with blank rarity uses Other. Unresolved printings with specific minimums for that finish are skipped. Signed, altered and playset rows are excluded.

### Coverage and safeguards

- **Offers.** Manabase's product panel returns up to 15 low-priced offers per country scope, product, language and finish. Its feed excludes your own listings. Selecting several countries queries each one separately. Percentiles describe the matching returned sample. A full 15-row response, truncation or missing records are flagged. Enable the strict sample option to reject those samples. Lookups are shared across groups and cached for five minutes. **停止读取** pauses the preview and **继续读取** resumes pending rows.
- **Guides.** Manabase's values in the account currency take priority. For missing figures the script requests the public [Cardmarket daily guide](https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_22.json) for the current game and, for GBP, the [ECB reference rate](https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml) unless you set a manual rate. Tampermonkey may ask for access to those two hosts on upgrade. The anonymous requests send no inventory, account or seller details. Only the game number appears in the guide URL. Rates apply to the downloaded EUR figures only.
- **Local files.** Use **导入导出 → 导入策略配置** and **保存设置** to transfer a profile for the same game and currency. The exported JSON includes blacklists. Keep it private. **下载报价示例** provides a template for a larger offer pool. Supply a current ISO timestamp in `asOf`, your seller name in `ownSeller`, and offers for each product ID, language ID and finish. Snapshots expire after 24 hours and replace the Manabase offer feed for this session only. Versions missing from a snapshot have no competitor quote.
- **Stock.** A read-only account can preview and export. Live updates require Manabase's **Enable live editing** control, a selection and an additional acknowledgement. The script never enables live editing. A confirmed live update changes the Cardmarket listing immediately. Local stock edits stay in Manabase.
- **Verification.** The script rereads rows before and after each write. It skips changed rows and previews older than 30 minutes. If a save cannot be verified, the batch stops. Use **重新读取** and check the saved prices before trying again. **当前组后停止** finishes the current group and leaves earlier confirmed changes in place.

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
