# shipping

Next in this group: [address](../address/README.md)

Courier quotes from AlleKurier, within Poland, for the basket's estimate and the checkout's shipping step.

## How it works
- `core/rules/parcelCalculator.ts`: the one packing rule. Each unit goes into the first box that still takes it (25 kg, 99,000 cm³). A box is as long and as wide as its largest unit and as high as the total volume needs. No stack passes 120 cm, where the carriers' prices jump. One order holds at most 50 units.
- `adapters/allekurier/rates.ts`: offers only the services that bring the parcel to the typed address. Lockers and pickup points are left out, because an order has no field that names one. Its log line names what was left out.
- No answer or a fault from the carrier is thrown. An empty list means that no service takes the boxes.
- The basket posts one parcel per unit to `POST /api/basket/shipping-rates` and shows the cheapest price, or "Calculated at checkout".
- The checkout asks again for the real address, and once more when the buyer chooses. The saved service, name and price are the carrier's.

## Left
- Lockers and pickup points: ask the buyer for the point's code, then offer those services again.

## Proofs
- `npm run proof:checkout`: `rates` and `save` in `tests/checkout/`.
