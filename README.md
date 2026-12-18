<!-- readme-skill:begin hero -->
# P9_TM_self_usage

[English](README.md) · [中文](README.zh-CN.md)

Tampermonkey userscripts for P9's internal use. Each script lives in its own folder and is installed, enabled, and updated independently. `README.md` is the default English guide; `README.zh-CN.md` is the Chinese edition.
<!-- readme-skill:end hero -->

## Fork installation and maintenance

Maintained by DreAmVirGo, based on [Tony's upstream project](https://github.com/tjx0726/P9_Tampermonkey). Install, homepage, and update URLs use this repository's `main` branch. Historical attribution and compatibility identities are retained.

- To switch an installed upstream copy, open the canonical install link for each script you use once and confirm the source change in Tampermonkey. Forking alone does not change an installed script's update source.
- Keep the existing `@name` and `@namespace` for in-place upgrades and saved settings. The CSV script's historical namespace is an identity string, not a download or network endpoint.
- Verify Royal Mail **1.1.6**, Manabase **1.3.0** and PowerTools **1.4.0**, with update/download URLs beginning `https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/`. Update any manually overridden update source too, and keep only one enabled copy per plugin.
- Upstream releases are not merged automatically. Merge upstream changes on a separate branch, review the diff, run tests, and verify fork-owned installation/update URLs before merging to `main` and increasing versions. Do not force-sync by discarding fork changes.
- The two former directories are migration endpoints only, not new-install entry points; both lead to this fork's canonical plugin. Upstream installations require the manual source switch first. Publishing here cannot redirect them automatically.

<!-- readme-skill:begin scripts -->
## Script catalog

| Script | Version | Purpose | Install | Documentation |
| --- | --- | --- | --- | --- |
| P9 Royal Mail CSV Processor | 1.1.6 | Process Manabase and TCGPowerTools CSV exports and check address mappings. | [Install script](https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/royal-mail-csv/royal-mail-csv.user.js) | [English](royal-mail-csv/README.md) · [中文](royal-mail-csv/README.zh-CN.md) |
| P9 TCGPowerTools | 1.4.0 | Tracking import, configurable shipping column with name/speed sorting, stock cooldown control, native order refresh, and default-on legacy redirect protection; draggable launcher/version switch and restricted new-domain sidebar | [Install script](https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-tcgpowertools/p9-tcgpowertools.user.js) | [English](p9-tcgpowertools/README.md) · [中文](p9-tcgpowertools/README.zh-CN.md) |
| P9 Manabase | 1.3.0 | Compare seller groups and guides using paged Cardmarket offers, set rarity and finish minimums, review changes and export prices. Includes Pickstream, packing, shipping, collection notes, tracking and order export. | [Install script](https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-manabase/p9-manabase.user.js) | [English](p9-manabase/README.md) · [中文](p9-manabase/README.zh-CN.md) |
| ~~TCG PowerTools - Stay on Legacy App~~ (deprecated) | 1.2.4 migration | Replaced by P9 TCGPowerTools; existing installations migrate through updates | Disabled — deprecated | [English](tcgpowertools-block-redirect/README.md) · [中文](tcgpowertools-block-redirect/README.zh-CN.md) |
<!-- readme-skill:end scripts -->

<!-- readme-skill:begin installation -->
## Installation and updates

1. Install and enable [Tampermonkey](https://www.tampermonkey.net/) in your browser.
2. Follow the relevant **Install script** link above and confirm installation in Tampermonkey.
3. Reload a page where the script applies and follow that script's documentation.

If you previously installed a script by copying its source or from a local URL without an update source, install this repository's version once through the relevant link above to register its update URLs. Confirm an update if prompted, and keep only one enabled copy of each script.

**Stay on Legacy App** is deprecated and its new-install link is disabled. Existing installations update to **P9 TCGPowerTools** through the retained migration URL, then follow the canonical plugin update URL. Allow any Tampermonkey source/permission confirmation. Keep one enabled copy if the merged plugin is already installed, and disable any remaining old-name tracking importer. The merged plugin includes default-on legacy redirect protection. On `new.tcgpowertools.com`, only Listing & Appraisal and Exports sidebar entries are enabled. The draggable launcher, version switch and shared settings are available; stock and tracking actions remain disabled.

The canonical folder and file are now `p9-tcgpowertools/p9-tcgpowertools.user.js`. The former update URL retains a migration copy; existing installations switch to the new URL after updating once.

Each script's `@updateURL` and `@downloadURL` point to its own file on this repository's `main` branch. Tampermonkey compares `@version` at the locally configured interval and handles new versions according to the **Automatic installation** setting. Enable update checks in Tampermonkey and enable automatic installation if desired.

```mermaid
flowchart TD
    A[Choose a script] --> B[Install from its Raw link]
    B --> C[Reload a matching page and use the script]
    C --> D[Tampermonkey periodically checks the version]
    D --> E[Install updates according to local settings]
```
<!-- readme-skill:end installation -->

<!-- readme-skill:begin structure -->
## Repository structure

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
├── tcgpowertools-block-redirect/  (migration only)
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

`orders.csv` contains fictional test data. Do not commit real orders, processed output, browser screenshots, or credentials to this public repository.
<!-- readme-skill:end structure -->

<!-- readme-skill:begin maintenance -->
## Maintenance and new scripts

- Give each script its own folder containing its `.user.js`, an English `README.md`, and any required supporting files. A Chinese `README.zh-CN.md` is optional; if present, keep it synchronized with the English guide.
- Increase that script's `@version` when publishing changes, and synchronize `package.json` if one exists.
- Keep the update URL's file path stable and point it to the `main` branch.
- Run the script's local checks before committing, then update the catalog above and the root [CHANGELOG](CHANGELOG.md).
- A newly added script requires a separate one-time installation by each user.

Local checks for the Royal Mail CSV script:

```sh
cd royal-mail-csv
npm run check
npm test
```

Local checks for P9 TCGPowerTools:

```sh
cd p9-tcgpowertools
npm run check
npm test
```

Run the P9 Manabase checks from the repository root.

```sh
cd p9-manabase
npm run check
npm test
```

The unit tests use Node.js's built-in test runner and require no npm dependencies. P9 TCGPowerTools' optional PDF integration checks require a local PDF.js module and private PDF/expectation files; see its guide. Installing and using the userscripts themselves requires neither Node.js nor a build step.
<!-- readme-skill:end maintenance -->
