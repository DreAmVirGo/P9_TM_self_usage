<!-- readme-skill:begin hero -->
# P9_TM_self_usage

[English](README.md) · [中文](README.zh-CN.md)

供 P9 内部使用的 Tampermonkey 用户脚本集合。每个脚本放在独立文件夹中，分别安装、启用和更新。默认英文文档为 `README.md`，中文版为 `README.zh-CN.md`。
<!-- readme-skill:end hero -->

## 本 Fork 的安装与维护

本仓库由 DreAmVirGo 维护，源自 [Tony 的上游项目](https://github.com/tjx0726/P9_Tampermonkey)。安装、主页及自动更新地址均使用本仓库的 `main`；历史记录和兼容性身份标识保留来源。

- 已安装 Tony 版本时，必须通过本页的正式安装链接逐个更新已使用的脚本，确认 Tampermonkey 显示的新来源。仅 Fork 不会改变浏览器里已安装的更新地址。
- 保留原有 `@name` 和 `@namespace`，以便原位更新及保留已有设置。CSV 脚本中的旧 namespace 仅是身份字符串，不是下载或网络请求地址。
- 更新后请核对 Royal Mail **1.1.6**、Manabase **1.3.0** 和 PowerTools **1.4.0**。更新及下载地址应以 `https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/` 开头。若启用了自定义更新地址，也要改为对应的本仓库地址。每个插件只保留一个启用副本。
- 上游更新不会自动合入此 Fork。先在独立分支合并、审查差异并运行测试；确认主页、安装及更新地址仍指向本仓库后，再合入 `main` 并提高版本。不要使用丢弃本地改动的强制同步。
- 两个旧目录仅保留迁移入口，不用于新安装；它们也只指向本 Fork 的正式插件。上游安装必须先手动切换来源，不会因为本 Fork 发布而自行迁移。

<!-- readme-skill:begin scripts -->
## 脚本目录

| 脚本 | 版本 | 用途 | 安装 | 说明 |
| --- | --- | --- | --- | --- |
| P9 Royal Mail CSV Processor | 1.1.6 | 处理 Manabase 和 TCGPowerTools 导出的 CSV，并核对地址映射。 | [安装脚本](https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/royal-mail-csv/royal-mail-csv.user.js) | [English](royal-mail-csv/README.md) · [中文](royal-mail-csv/README.zh-CN.md) |
| P9 TCGPowerTools | 1.4.0 | Tracking 导入、可开关并按名称或速度排序的配送列、库存冷却控制、原生订单刷新、默认开启的旧版跳转保护，以及可拖动入口、新旧版切换和新版侧栏限制 | [安装脚本](https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-tcgpowertools/p9-tcgpowertools.user.js) | [English](p9-tcgpowertools/README.md) · [中文](p9-tcgpowertools/README.zh-CN.md) |
| P9 Manabase | 1.3.0 | Cardmarket 分页报价、多组卖家与价格指南比价、按罕贵度和卡面保底、核价导出、Pickstream、打包发货、自取备注、Royal Mail tracking 和 Pick Group CSV | [安装脚本](https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-manabase/p9-manabase.user.js) | [English](p9-manabase/README.md) · [中文](p9-manabase/README.zh-CN.md) |
| ~~TCG PowerTools - Stay on Legacy App~~（deprecated） | 1.2.4 迁移版 | 已由 P9 TCGPowerTools 取代；已有安装通过更新迁移 | 已禁用 — deprecated | [English](tcgpowertools-block-redirect/README.md) · [中文](tcgpowertools-block-redirect/README.zh-CN.md) |
<!-- readme-skill:end scripts -->

<!-- readme-skill:begin installation -->
## 安装与更新

1. 在浏览器中安装并启用 [Tampermonkey](https://www.tampermonkey.net/)。
2. 点击上方对应脚本的「安装脚本」链接，在 Tampermonkey 页面确认安装。
3. 刷新脚本适用的网页，按该脚本的使用说明操作。

已有手动粘贴或从本地地址安装、没有更新来源的脚本时，需要通过上方对应链接安装一次本仓库版本，以保存更新地址。若提示更新现有脚本，确认更新；安装后检查每个脚本只保留一个启用的副本。

**Stay on Legacy App** 已 deprecated，新安装链接已禁用。已有安装通过保留的迁移地址更新为 **P9 TCGPowerTools**，随后跟随正式插件更新地址；如 Tampermonkey 提示来源或权限变化，请确认更新。已安装合并插件时只保留一个启用副本，并停用仍存在的旧名称 tracking 导入器。合并插件默认开启旧版跳转保护。在 `new.tcgpowertools.com` 仅允许使用 Listing & Appraisal 和 Exports 侧栏入口；提供可拖动入口、新旧版切换和共享设置，库存及 tracking 操作保持禁用。

插件的主目录和文件现统一为 `p9-tcgpowertools/p9-tcgpowertools.user.js`。旧更新地址保留迁移副本；已有安装完成一次更新后，后续从新地址检查更新。

每个脚本的 `@updateURL` 和 `@downloadURL` 指向本仓库 `main` 分支中自己的文件。Tampermonkey 按本地检查周期比较 `@version`，并根据「自动安装」设置处理新版。请在 Tampermonkey 中启用更新检查，并按需要启用自动安装。

```mermaid
flowchart TD
    A[选择所需脚本] --> B[通过 Raw 链接安装]
    B --> C[刷新适用网页并使用]
    C --> D[Tampermonkey 定期检查版本]
    D --> E[按本地设置安装新版]
```
<!-- readme-skill:end installation -->

<!-- readme-skill:begin structure -->
## 文件结构

```text
P9_TM_self_usage/
├── .agents/
│   └── .gitkeep
├── AGENTS.md
├── README.md
├── README.zh-CN.md
├── CHANGELOG.md
├── royal-mail-csv/
│   ├── README.md
│   ├── README.zh-CN.md
│   ├── royal-mail-csv.user.js
│   ├── package.json
│   └── test/
│       ├── rules.test.cjs
│       └── fixtures/
│           └── orders.csv
├── tcgpowertools-block-redirect/
│   ├── README.md
│   ├── README.zh-CN.md
│   └── tcgpowertools-stay-on-legacy.user.js
├── tcgpowertools-tracking/  (migration only)
│   ├── README.md
│   ├── README.zh-CN.md
│   └── tcgpowertools-royal-mail-tracking.user.js
├── p9-tcgpowertools/
│   ├── README.md
│   ├── README.zh-CN.md
│   ├── p9-tcgpowertools.user.js
│   ├── package.json
│   └── test/
│       ├── importer.test.cjs
│       ├── refresh.test.cjs
│       ├── navigation.test.cjs
│       ├── shipping.test.cjs
│       ├── pdf-sample.test.cjs
│       └── tools.test.cjs
└── p9-manabase/
    ├── README.md
    ├── README.zh-CN.md
    ├── p9-manabase.user.js
    ├── package.json
    └── test/
        ├── pricing.test.cjs
        └── workflow.test.cjs
```

`orders.csv` 是虚构的测试数据。实际订单、处理结果、浏览器截图和凭据不应提交到此公开仓库。
<!-- readme-skill:end structure -->

<!-- readme-skill:begin maintenance -->
## 维护与新增脚本

- 每个脚本使用独立文件夹，包含自己的 `.user.js`、英文 `README.md` 和所需配套文件。中文 `README.zh-CN.md` 可选；提供时应与英文说明同步维护。
- 发布改动时提高该脚本的 `@version`；有 `package.json` 时同步版本号。
- 保持更新地址中的文件路径稳定，并指向 `main` 分支。
- 提交前执行该脚本的本地检查，更新上方目录和根目录 [CHANGELOG](CHANGELOG.md)。
- 新增到仓库的脚本需要用户单独安装一次。

Royal Mail CSV 脚本的本地检查：

```sh
cd royal-mail-csv
npm run check
npm test
```

P9 TCGPowerTools 的本地检查：

```sh
cd p9-tcgpowertools
npm run check
npm test
```

在仓库根目录执行以下命令即可检查 P9 Manabase。

```sh
cd p9-manabase
npm run check
npm test
```

单元测试使用 Node.js 内置测试运行器，无需安装 npm 依赖。P9 TCGPowerTools 的可选 PDF 集成检查需要本地 PDF.js 模块和私有 PDF/预期结果文件，详见其说明。安装和使用脚本本身无需 Node.js 或构建步骤。
<!-- readme-skill:end maintenance -->
