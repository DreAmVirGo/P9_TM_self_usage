# P9 Manabase

[English](README.md) · [中文](README.zh-CN.md)

用于 Pickstream 拣货、打包和发货、导入 Royal Mail 面单的 tracking，以及导出供 P9 Royal Mail CSV Processor 使用的 Pick Group 订单。

## 安装

1. 启用 [Tampermonkey](https://www.tampermonkey.net/)，打开[脚本安装链接](https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-manabase/p9-manabase.user.js)。使用本地版本时，将 [p9-manabase.user.js](p9-manabase.user.js) 的内容粘贴到 Tampermonkey 的新脚本并保存。
2. 刷新 [Manabase](https://manabase.co.uk/)，点击默认在右下角的 **P9 Manabase**。拖动按钮即可移动，浏览器会记住它的位置并同步到其他页面和标签页。

当前版本 **1.1.11**。插件入口和弹窗跟随 Manabase 的浅色和深色主题。

## 设置

打开 **P9 Manabase → Settings** 可单独开启或关闭各项功能，包括 tracking 导入、CSV 导出、Pickstream 的 box code 与数量圆点、打包和拆包按钮、发货按钮、订单勾选、issue 提示、Orders 页打包状态筛选、**Collection** 按钮，以及入口按钮拖动。

各项功能默认开启。每项选择会单独保存，并在同一浏览器的标签页间同步。关闭入口拖动后，按钮回到右下角。重新开启后会恢复到之前保存的位置。

## Pickstream 的 box code

在 Pickstream 中，如果备注末尾有 `.C3.` 或 `.G5.10.` 这种由点号包住的 box code，卡片图片上的信息条会在语言国旗右侧显示金色标签。

**Settings → Show box codes in Pickstream** 默认开启，切换后立即生效，设置会在页面和标签页之间保留。

**✓ Pick** 按钮上的圆点数量与该行的卡牌数量一致。

## 导出 Pick Group CSV

1. 点击 **Pickstream manager** 中 **Open in Pickstream** 旁的 **Export CSV**，或点击该组打包页面上 **Open Pickstream** 左侧的 **Export CSV**。两个入口导出同一个订单组的相同文件。
2. 用 **P9 Royal Mail CSV Processor** 打开下载的文件。[English](../royal-mail-csv/README.md) · [中文](../royal-mail-csv/README.zh-CN.md)

**Settings → Show Export CSV button on Pick Groups** 默认开启，切换后立即生效。

导出保留 Royal Mail CSV 处理器及 Click & Drop 字段映射用到的 19 个源数据列。PID 由页面显示的组名和订单在组内的顺序组成，编号至少两位。B 组首单的 PID 为 `B01`。

| 用途 | CSV 列 |
| --- | --- |
| 订单参考号、面单 SKU 和筛选 | `idOrder`、`PID`、`articles`、`issues` |
| 寄送信息 | `dateBought`、`shippingMethod` |
| 收货地址 | `shippingAddressName`、`shippingAddressExtra`、`shippingAddressStreet`、`shippingAddressCity`、`shippingAddressZip`、`shippingAddressCountry` |
| 现有 Click & Drop 映射 | `phone`、`temporaryEmail`、`articleCategories`、`articleValue`、`totalValue`、`currencyCode`、`note` |

Manabase 把附加地址显示在街道上方。导出时，城市和邮编之前的最后一行写入 `shippingAddressStreet`，上方的附加地址写入 `shippingAddressExtra`。单行地址的 Extra 留空。

导出时按 `shipment-{idOrder}@cardmarket.com` 生成 `temporaryEmail`，用于 Click & Drop 的 **Email** 字段。电话和配送说明留空。能识别为万智牌单卡的订单会填入商品类别。**UK Signed Large Letter (1st Class Signed For) (Online)** 会导出为处理器识别的对应 Signed For 服务名称。

CSV 包含该组全部订单。`issues` 列逐行写入 Manabase 拣货备注和缺卡标记，无 issue 时留空。处理器默认开启的 **Remove orders with issues** 会过滤这些订单。缺失的寄送字段会在导出时单独提示。

## 打包和发货

- **Pack Orders**、**Unpack Orders** 和 **Ship Orders** 位于 **Open Pickstream** 旁。勾选一个或多个订单后，可用 **Selected** 处理符合条件的已勾选订单。**All Orders** 面向整组订单。组内有拣货 issue 时，**No-issue Orders** 会跳过这些订单。批量拆包会清除所选范围内订单在当前浏览器的打包状态。
- **Ship Orders** 包含符合发货条件的未打包订单。确认弹窗会提示发货状态将强制推送到 Cardmarket，且不可撤销。
- 用每个订单状态旁的 **Pack** 或 **Unpack** 更改打包状态。该状态保存在当前浏览器配置中，并在该配置的标签页间共享。
- 在 **Orders** 页，**Unpacked** 显示已付款但未打包的订单，**Packed** 显示已付款且已打包的订单。两个分类都读取当前浏览器保存的状态，并保留现有订单搜索条件和分页。
- 已打包且具备 Manabase 原生发货操作的订单可以点 **Ship**。确认后由 Manabase 提交到 Cardmarket，再读取订单状态进行验证。发货不可撤销。
- **Ship** 旁的固定宽度胶囊用红色 **Issue: N** 显示拣货 issue 数量，没有 issue 时显示灰色 **No Issue**。显示 issue 数量时，订单摘要中的重复 **Picking notes** 提示会收起。展开订单可查看备注。

在订单详情页点击 **Mark as shipped** 右侧的 **Collection**，即可给该订单在 Pick Group 中的每条单卡记录添加一条内容为 `Collection` 的 Manabase Pickstream 备注。已有该备注的记录会自动跳过。如果部分备注保存失败，再次点击 **Collection** 可重试剩余记录。

这些备注会显示在 Pickstream 和 CSV 的 `issues` 列中。通过 **Settings → Show Collection button on order details** 可开启或关闭按钮。

[打包、拆包和发货图标由 Icons8 提供](https://icons8.com/)。

## 导入 Royal Mail tracking

1. 打开 **P9 Manabase → Add Tracking Number**，选择带有文字层的 Royal Mail 面单 PDF。
2. 核对 Cardmarket 订单号、面单 tracking 和当前 tracking，再选择要更新的订单。相同的 tracking 和无 tracking 的面单会跳过。需要替换已有 tracking 时，启用 **Allow overwriting different tracking numbers**。
3. 点击 **Add tracking to N selected orders**。脚本逐单通过 Manabase 的 **Save tracking** 操作保存，再重新读取订单验证结果。遇到无法确认的保存时，用 **Reload Orders and Recheck** 核对当前值。

浏览器使用从 jsDelivr 加载的固定版本 PDF.js 在本地读取 PDF，并以面单的 **Customer Ref** 作为 Cardmarket 订单号。

```mermaid
flowchart TD
    A[导出 Pick Group] --> B[处理 CSV 并生成 Royal Mail 面单]
    B --> C[在 P9 Manabase 选择面单 PDF]
    C --> D[核对并选择匹配的 Cardmarket 订单]
    D --> E[保存 tracking 并重新读取订单验证]
```

## 本地检查

```sh
npm run check
npm test
```
