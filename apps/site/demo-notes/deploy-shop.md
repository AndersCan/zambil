---
description: How to deploy the shop to production, and how to roll it back.
triggers: [deploy the shop, ship to production]
---

1. `pnpm test` must pass.
2. `fly deploy --app shop-prod`
3. If checkout errors rise, `fly releases rollback --app shop-prod`.
