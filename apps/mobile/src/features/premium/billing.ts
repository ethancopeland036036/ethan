import { NO_ENTITLEMENT, type Billing } from '@tpg/core';
/** There is no store outside iOS and Android. */
export const billing: Billing = {
  available: false,
  products: async () => [],
  purchase: async () => ({ result: 'failed' }),
  restore: async () => NO_ENTITLEMENT,
  refresh: async () => NO_ENTITLEMENT,
};
