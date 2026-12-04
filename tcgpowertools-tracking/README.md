# P9 TCGPowerTools update migration

[English](README.md) · [中文](README.zh-CN.md)

The maintained plugin is in [p9-tcgpowertools](../p9-tcgpowertools/README.md).

[Install or update P9 TCGPowerTools](https://raw.githubusercontent.com/DreAmVirGo/P9_TM_self_usage/main/p9-tcgpowertools/p9-tcgpowertools.user.js).

This directory exists only to preserve the Raw update URL used by older installations. Its complete **1.2.2** userscript preserves the upstream 1.2.1 implementation, name and namespace, with fork-specific metadata and update/download URLs pointing to the canonical directory. After an existing installation updates, later checks use the new URL. Tampermonkey must have update checks enabled; automatic installation depends on local settings.

```mermaid
flowchart TD
    A[Existing installation checks the former URL] --> B[Find version 1.2.2]
    B --> C[Download the canonical userscript]
    C --> D[Future updates use the new URL]
```

Keep this migration copy frozen. Make future feature changes in `p9-tcgpowertools/`; do not maintain a second implementation here. The complete copy also keeps direct use of the former URL functional. No extra migration script needs to be enabled.
