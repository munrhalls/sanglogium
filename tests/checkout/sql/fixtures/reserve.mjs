// Fixtures for the P4 reserve proof: alien product ids and synthetic buyers only.
// Plain data and pure helpers. No production code, no network, no secrets.

export const NOW = '2026-12-18T10:00:00.000Z';
export const SHIPPING_GROSZ = 2460;
export const SERVICE_ID = 'svc_parcel_economy';

export const QUILL = 'prod-zq7-quillfeather';
export const FLUX = 'prod-zq7-fluxcord';
export const LAST = 'prod-zq7-lastone';
export const PLENTY = 'prod-zq7-plenty';

export const TABLES = ['offers', 'orders', 'order_contacts', 'order_lines', 'payments', 'payment_events'];

export const CONTACT = { name: 'Synthetic Buyer', email: 'buyer@example.invalid', phone: '+48 000 000 000' };
export const ADDRESS = { street: 'Przykladowa', building: '1', postcode: '02-001', locality: 'Warszawa', country: 'PL' };
export const REGISTRY = { teryt_locality: 'SYN-LOCALITY-1', teryt_street: 'SYN-STREET-1' };

export const OFFERS = [
  { product_id: QUILL, sellable: true, unit_gross_grosz: 123000, vat_bps: 2300, weight_g: 14200, length_mm: 430, width_mm: 310, height_mm: 180, opening_units: 1 },
  { product_id: FLUX, sellable: true, unit_gross_grosz: 6150, vat_bps: 2300, weight_g: 310, length_mm: 240, width_mm: 180, height_mm: 40, opening_units: 2 },
  { product_id: LAST, sellable: true, unit_gross_grosz: 5000, vat_bps: 2300, weight_g: 420, length_mm: 200, width_mm: 150, height_mm: 60, opening_units: 1 },
  { product_id: PLENTY, sellable: true, unit_gross_grosz: 1000, vat_bps: 2300, weight_g: 90, length_mm: 120, width_mm: 90, height_mm: 30, opening_units: 50 },
];

const TITLES = {
  [QUILL]: 'Quillfeather amplifier',
  [FLUX]: 'Fluxcord cable',
  [LAST]: 'Lastone patch cable',
  [PLENTY]: 'Plenty sticker sheet',
};

export function bulkOffers(count) {
  return Array.from({ length: count }, (_, i) => ({
    product_id: `prod-zq7-bulk-${String(i + 1).padStart(2, '0')}`,
    sellable: true,
    unit_gross_grosz: 1000,
    vat_bps: 2300,
    weight_g: 60,
    length_mm: 100,
    width_mm: 80,
    height_mm: 20,
    opening_units: 1,
  }));
}

const CATALOG = [...OFFERS, ...bulkOffers(21)];

export function offerWith(productId, changes) {
  const base = OFFERS.find((o) => o.product_id === productId);
  if (!base) throw new Error(`fixture has no offer ${productId}`);
  return { ...base, ...changes };
}

export function at(minutes) {
  return new Date(Date.parse(NOW) + minutes * 60_000).toISOString();
}

// Round-half-up of gross * 2300 / 12300, computed exactly with BigInt.
export function vatOf(gross) {
  return Number((BigInt(gross) * 46n + 123n) / 246n);
}

export function goodsOf(lines) {
  return Number(lines.reduce((sum, l) => sum + BigInt(l.quantity) * BigInt(l.unit_gross_grosz), 0n));
}

export function line(productId, quantity = 1, extra = {}) {
  const offer = CATALOG.find((o) => o.product_id === productId);
  return {
    product_id: productId,
    quantity,
    version: 1,
    unit_gross_grosz: offer?.unit_gross_grosz ?? 1000,
    title: TITLES[productId] ?? `Synthetic ${productId}`,
    ...extra,
  };
}

// Every id and digest derives from one tag, so the same tag always means the same request.
export function cmd(tag, over = {}) {
  const lines = over.lines ?? [line(QUILL, 1)];
  const shipping = over.shipping_gross_grosz ?? SHIPPING_GROSZ;
  const goods = over.goods_gross_grosz ?? goodsOf(lines);
  const gross = over.gross_grosz ?? goods + shipping;
  const vat = over.vat_grosz ?? vatOf(gross);
  return {
    order_id: `ord_${tag}`,
    payment_id: `pay_${tag}`,
    checkout_id: `chk_${tag}`,
    request_key: `key_${tag}`,
    request_digest: `rq_${tag}`,
    quote_digest: `qt_${tag}`,
    basket_digest: `bk_${tag}`,
    owner: { kind: 'member', ref: `usr_${tag}` },
    service_id: SERVICE_ID,
    contact: CONTACT,
    address: ADDRESS,
    registry: REGISTRY,
    ...over,
    lines,
    goods_gross_grosz: goods,
    shipping_gross_grosz: shipping,
    gross_grosz: gross,
    vat_grosz: vat,
  };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lit(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return `'${text.replaceAll("'", "''")}'`;
}

export async function importOffers(session, offers) {
  const rows = await session.rows(`select checkout.import_offers(${lit(offers)}::jsonb) as imported`);
  return rows[0].imported;
}

export async function reserve(session, command, now) {
  const rows = await session.rows(
    `select checkout.reserve_order(${lit(command)}::jsonb, ${lit(now)}::timestamptz) as result`,
  );
  return rows[0].result;
}

export async function stock(admin, productId) {
  const rows = await admin.rows(`select available_units from checkout.offers where product_id = ${lit(productId)}`);
  return rows[0].available_units;
}

export async function minStock(admin) {
  const rows = await admin.rows('select min(available_units) as m from checkout.offers');
  return rows[0].m;
}

export async function counts(admin) {
  const rows = await admin.rows(`select
    (select count(*)::int from checkout.orders) as orders,
    (select count(*)::int from checkout.order_lines) as order_lines,
    (select count(*)::int from checkout.order_contacts) as order_contacts,
    (select count(*)::int from checkout.payments) as payments,
    (select count(*)::int from checkout.payment_events) as payment_events`);
  return rows[0];
}

// Stock conservation: available + units held by reserved|committed|dispatched orders = opening, per offer.
export async function conserved(admin) {
  const rows = await admin.rows(`select o.product_id, o.opening_units, o.available_units,
    coalesce((select sum(l.quantity) from checkout.order_lines l
      join checkout.orders od on od.order_id = l.order_id
      where l.product_id = o.product_id and od.allocation in ('reserved', 'committed', 'dispatched')), 0) as held
    from checkout.offers o`);
  return rows.length > 0 && rows.every((r) => r.available_units + r.held === r.opening_units);
}

// Cancel semantics for the proof: the order is released and its units return to stock in one commit.
export async function release(admin, orderId) {
  const { err } = await admin.run(`begin;
update checkout.offers o set available_units = o.available_units + h.qty
  from (select product_id, sum(quantity)::int as qty from checkout.order_lines
        where order_id = ${lit(orderId)} group by product_id) h
  where o.product_id = h.product_id;
update checkout.orders set allocation = 'released' where order_id = ${lit(orderId)};
commit;`);
  if (/^ERROR:/m.test(err)) throw new Error(err.trim());
}
