import type { Finding, IdempotencyRow, SaleTx, Store } from "@/features/sale/core/ports";
import type {
  LedgerPosting,
  Offer,
  Payment,
  PaymentStatus,
  PlaceResult,
  SaleOrder,
} from "@/features/sale/core/types/saleTypes";

type MemoryDb = {
  offers: Map<string, Offer>;
  orders: Map<string, SaleOrder>;
  payments: Map<string, Payment>;
  paymentByOrder: Map<string, string>;
  idem: Map<string, IdempotencyRow>;
  ledger: LedgerPosting[];
  events: Set<string>;
  findings: Finding[];
  queue: Promise<void>;
};

function copyOffer(offer: Offer): Offer {
  return { ...offer };
}

function copyOrder(order: SaleOrder): SaleOrder {
  return {
    ...order,
    address: { ...order.address },
    lines: order.lines.map((line) => ({ ...line })),
    parcels: order.parcels.map((parcel) => ({ ...parcel })),
  };
}

export type MemoryStore = Store & {
  editOffer(productId: string, patch: Partial<Offer>): void;
  idemResponse(key: string): PlaceResult | null | undefined;
};

export function createMemoryStore(offers: readonly Offer[]): MemoryStore {
  const db: MemoryDb = {
    offers: new Map(offers.map((offer) => [offer.productId, { ...offer }])),
    orders: new Map(),
    payments: new Map(),
    paymentByOrder: new Map(),
    idem: new Map(),
    ledger: [],
    events: new Set(),
    findings: [],
    queue: Promise.resolve(),
  };

  function tx(): SaleTx {
    return {
      async findIdempotency(key) {
        const row = db.idem.get(key);
        return row ? { ...row } : null;
      },
      async insertIdempotency(row) {
        if (db.idem.has(row.key)) return false;
        db.idem.set(row.key, { ...row });
        return true;
      },
      async saveIdempotency(key, response) {
        const row = db.idem.get(key);
        if (!row) return;
        row.response = response;
      },
      async offersByIds(ids) {
        return ids.flatMap((id) => {
          const offer = db.offers.get(id);
          return offer ? [copyOffer(offer)] : [];
        });
      },
      async decrementStock(productId, quantity) {
        const offer = db.offers.get(productId);
        if (!offer || offer.stock < quantity) return false;
        offer.stock -= quantity;
        return true;
      },
      async restoreStock(productId, quantity) {
        const offer = db.offers.get(productId);
        if (!offer) return;
        offer.stock += quantity;
      },
      async insertOrder(order) {
        db.orders.set(order.id, copyOrder(order));
      },
      async insertPayment(payment) {
        db.payments.set(payment.id, { ...payment });
        db.paymentByOrder.set(payment.orderId, payment.id);
      },
      async getOrder(id) {
        const order = db.orders.get(id);
        return order ? copyOrder(order) : null;
      },
      async getPayment(id) {
        const payment = db.payments.get(id);
        return payment ? { ...payment } : null;
      },
      async getPaymentForOrder(orderId) {
        const id = db.paymentByOrder.get(orderId);
        if (!id) return null;
        const payment = db.payments.get(id);
        return payment ? { ...payment } : null;
      },
      async setOrderStatus(id, status) {
        const order = db.orders.get(id);
        if (!order) return;
        order.status = status;
      },
      async setPayment(id, status: PaymentStatus, providerRef) {
        const payment = db.payments.get(id);
        if (!payment) return;
        payment.status = status;
        payment.providerRef = providerRef;
      },
      async compareAndSetPayment(id, from, to, providerRef) {
        const payment = db.payments.get(id);
        if (!payment || payment.status !== from) return false;
        payment.status = to;
        payment.providerRef = providerRef;
        return true;
      },
      async insertLedger(postings) {
        db.ledger.push(...postings.map((posting) => ({ ...posting })));
      },
      async ledgerForPayment(paymentId) {
        return db.ledger.filter((posting) => posting.paymentId === paymentId).map((posting) => ({ ...posting }));
      },
      async insertLedgerIfEmpty(paymentId, postings) {
        if (db.ledger.some((posting) => posting.paymentId === paymentId)) return false;
        db.ledger.push(...postings.map((posting) => ({ ...posting })));
        return true;
      },
      async listPayments() {
        return [...db.payments.values()].map((payment) => ({ ...payment }));
      },
      async seenEvent(eventId) {
        return db.events.has(eventId);
      },
      async markEvent(eventId) {
        db.events.add(eventId);
      },
    };
  }

  return {
    transaction(fn) {
      const run = db.queue.then(() => fn(tx()));
      db.queue = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    },
    async readOffers(ids) {
      return tx().offersByIds(ids);
    },
    async readOrder(id) {
      return tx().getOrder(id);
    },
    async readLedger(paymentId) {
      return tx().ledgerForPayment(paymentId);
    },
    async listPayments() {
      return tx().listPayments();
    },
    async replaceFindings(findings) {
      db.findings = findings.map((finding) => ({ ...finding }));
    },
    async readFindings() {
      return db.findings.map((finding) => ({ ...finding }));
    },
    editOffer(productId, patch) {
      const offer = db.offers.get(productId);
      if (!offer) return;
      Object.assign(offer, patch);
    },
    idemResponse(key) {
      return db.idem.get(key)?.response;
    },
  };
}
