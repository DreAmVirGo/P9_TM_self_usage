# P9 Manabase

[English](README.md) · [中文](README.zh-CN.md)

用于 Listing Studio 和库存的多策略定价、Pickstream 拣货、打包发货、导入 Royal Mail 面单 tracking，以及导出供 P9 Royal Mail CSV Processor 使用的 Pick Group 订单。

## 安装

1. 启用 [Tampermonkey](https://www.tampermonkey.net/)，打开[脚本安装链接](https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-manabase/p9-manabase.user.js)。使用本地版本时，将 [p9-manabase.user.js](p9-manabase.user.js) 的内容粘贴到 Tampermonkey 的新脚本并保存。
2. 刷新 [Manabase](https://manabase.co.uk/)，点击默认在右下角的 **P9 Manabase**。拖动按钮即可移动，浏览器会记住它的位置并同步到其他页面和标签页。

当前版本 **1.2.0**。插件入口和弹窗跟随 Manabase 的浅色和深色主题。

## 设置

打开 **P9 Manabase → Settings** 可单独开启或关闭各项功能，包括 P9 Pricing 批量定价、tracking 导入、CSV 导出、Pickstream 的 box code 与数量圆点、打包和拆包按钮、发货按钮、订单勾选、issue 提示、Orders 页打包状态筛选、**Collection** 按钮，以及入口按钮拖动。

各项功能默认开启。每项选择会单独保存，并在同一浏览器的标签页间同步。关闭入口拖动后，按钮回到右下角。重新开启后会恢复到之前保存的位置。

## P9 Pricing 批量定价

在 [Listing Studio](https://manabase.co.uk/listing/) 或 [Stock](https://manabase.co.uk/stock/) 的 **Singles** 页点击 **P9 Pricing**，也可以从 **P9 Manabase → Pricing · 批量定价** 打开。插件独立计算价格，无需打开原生 Autoprice。

1. 在**竞争对手**中设置国家、卖家类型、最低评级、成交笔数和每条挂单的最低数量。每个组都有独立的**本组黑名单**。输入完整用户名，用逗号或换行分隔，匹配时忽略大小写。默认匹配同品相或更好的挂单，也可以限定同品相、每个卖家只取最低一条。
2. 在**定价策略**中选竞争对手、Cardmarket 价格指南或组合策略。同一个卖家组能供多条策略使用。点**复制**可以保留原策略，再修改副本。
3. 在**最低价**中按罕贵度填写 **Regular 普通卡**和 **Foil 闪卡**的每张底价。支持添加 Manabase 实际使用的罕贵度名称。空格继承同一列的 **Other**。初始值尽量沿用 Manabase 当前游戏的最低价。点**保存设置**后，定价配置保存在当前浏览器。
4. 回到**批量定价**，选择范围和策略，闪卡可单独指定策略。先勾几张卡点**预览**。展开**定价依据**可查匹配卖家、样本数、计算过程、指南来源及底价。**导出核价 CSV** 会导出当前筛选的全部结果页，包含未勾选行、各策略价格和警告。
5. 勾选要改的行，点**核对改价**，检查总额后点**确认写入**。表头全选会选中当前筛选范围内跨页的全部可选行。在 Listing Studio 只改未上架草稿的价格，后续上架仍由你在 Manabase 操作。

### 常用策略

初始的 **Listing Strategy** 在两项结果中取较高价。第一项取英国专业卖家（含 Powerseller）、至少 2,000 笔成交、评级 Very good 或以上的 P15，再减 0.02。第二项取英国全部类型卖家、评级 Average 或以上、不限成交笔数的 P20，再减 0.02。公开示例中的黑名单为空。

| 需求 | 设置 |
| --- | --- |
| 比英国专业卖家的 P20 低两便士 | 选专业卖家组，选**从低到高的百分位**，取价位置填 `20`，倍率填 `100`，GBP 固定加减填 `-0.02`，四舍五入到 `£0.01`。 |
| 同时比较四个价格 | 选**组合多个策略或 CM 参考价**，比较方式选 **MAX**，勾选两条竞争对手策略、**120% Trend** 和 **CM AVG 7**。 |
| 主策略缺价时才用备用价 | 选**按顺序取首个有效价**，勾选主策略和各个备用策略，用箭头调整优先级。使用备用价的行需手动勾选。 |

筛选后按价格从低到高排列。12 条报价的 P20 取第 3 条，因为 12 × 20% 向上取整为 3。P0 取最低价。选**最低前 N% 的均价**并填 20 时，取这三条的平均值。选**第 N 低价**时，报价不足 N 条会取最后一条。若希望不足时跳过，把最低样本数也设为 N。

组合策略至少选两个不同的输入，可以嵌套其他组合，也能直接勾选 **Trend、Lowest、Average、AVG 1、AVG 7、AVG 30**。支持 MAX、MIN、中位数、均价、百分位和按优先级取价。保存时会检查循环引用。默认比较时缺任一项就跳过该卡。取消勾选**要求所有输入都有报价**后可忽略缺价项。全部缺价时保留原价，不会按零价或底价出售。

每条策略先乘倍率和可选品相系数，再加减固定金额并取整，最后只对最终结果应用一次罕贵度和卡面底价，最低为账户币种的 0.02。已确认版本但罕贵度为空时用 Other。无法确认版本且该卡面另设了具体罕贵度底价时跳过。签名、改画或套牌需单独核价。

### 报价范围和写入保护

- **竞争对手报价**来自 Manabase 商品页。同一国家范围、产品、语言和闪卡属性最多返回 15 条低价挂单，已排除自己的挂单。多选国家时逐国查询。百分位按筛选后的返回样本计算。满 15 条、行情截断或漏项时会标记，也可以勾选严格模式跳过这些样本。同一报价在多个卖家组间复用，缓存 5 分钟。点**停止读取**可暂停，点**继续读取**可接着算剩下的行。
- **价格指南**优先使用 Manabase 已换算好的账户币种价格。缺少某项时按当前游戏读取 [Cardmarket 每日价格文件](https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_22.json)。GBP 账户默认用 [ECB 参考汇率](https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml)，也可手填汇率。更新时 Tampermonkey 可能提示授权这两个域名。外部请求为匿名读取，指南网址只包含游戏编号，不发送库存、账户或卖家资料。汇率仅用于每日文件中的欧元价格。
- **本地配置与报价**按游戏和币种区分。用**导入导出 → 导入策略配置 → 保存设置**迁移同游戏同币种配置。导出的 JSON 含黑名单，请妥善保管。若有更完整的挂单数据，点**下载报价示例**获取模板，在 `asOf` 填采集时间（ISO 格式），`ownSeller` 填本店卖家名，按产品编号、语言编号和闪卡属性提供报价。快照限 24 小时内，仅在本次打开期间替代 Manabase 竞争对手行情。文件中没有的版本按竞品缺价处理。
- **库存页**的只读账号可以预览和导出。实时改价需要有权限的账号先在 Manabase 开启 **Enable live editing**，再勾选在售行并额外确认。插件不会开启实时编辑。确认后在售改价会立即提交到 Cardmarket。本地库存只更新 Manabase。
- **写入前后都会重新读取库存或草稿**。原始数据已变、预览超过 30 分钟的行会跳过。写入后无法回读确认时停止整批，请点**重新读取**核对后再操作。点**当前组后停止**会完成正在处理的一组，已确认保存的改价会保留。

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
