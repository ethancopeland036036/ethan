import { Platform } from 'react-native';
import Purchases, { PRODUCT_CATEGORY, PURCHASES_ERROR_CODE, type CustomerInfo, type PurchasesStoreProduct } from 'react-native-purchases';
import { NO_ENTITLEMENT, type Billing, type Entitlement } from '@tpg/core';
import { OWNER } from '@/config/owner';

/** RevenueCat over Apple In-App Purchase and Google Play Billing. It verifies receipts on its servers. */
const key = Platform.OS === 'ios' ? OWNER.premium.iosKey : OWNER.premium.androidKey;
let configured = false;
function sdk(): typeof Purchases {
  if (!configured) { Purchases.configure({ apiKey: key }); configured = true; }
  return Purchases;
}

function read(info: CustomerInfo): Entitlement {
  const e = info.entitlements.active[OWNER.premium.entitlement];
  if (!e) return { ...NO_ENTITLEMENT, verifiedAt: Date.now() };
  return { active: true, productId: e.productIdentifier, expiresAt: e.expirationDate ? Date.parse(e.expirationDate) : null, verifiedAt: Date.now() };
}

const products = new Map<string, PurchasesStoreProduct>();

export const billing: Billing = {
  available: key !== '',
  async products() {
    const ids = [...OWNER.premium.productIds];
    const [one, subs] = await Promise.all([
      sdk().getProducts(ids, PRODUCT_CATEGORY.NON_SUBSCRIPTION),
      Platform.OS === 'android' ? sdk().getProducts(ids, PRODUCT_CATEGORY.SUBSCRIPTION) : Promise.resolve([]),
    ]);
    [...one, ...subs].forEach((p) => products.set(p.identifier, p));
    return ids.flatMap((id) => {
      const p = [...products.values()].find((x) => x.identifier === id || x.identifier.startsWith(`${id}:`));
      return p ? [{ id: p.identifier, title: p.title, price: p.priceString, kind: p.subscriptionPeriod ? ('subscription' as const) : ('lifetime' as const) }] : [];
    });
  },
  async purchase(id) {
    const p = products.get(id);
    if (!p) return { result: 'failed' };
    try {
      const { customerInfo } = await sdk().purchaseStoreProduct(p);
      const entitlement = read(customerInfo);
      return { result: entitlement.active ? 'purchased' : 'pending', entitlement };
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return { result: 'cancelled' };
      if (code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return { result: 'pending' };
      return { result: 'failed' };
    }
  },
  restore: async () => read(await sdk().restorePurchases()),
  refresh: async () => read(await sdk().getCustomerInfo()),
};
