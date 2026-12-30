# address

Next in this group: [checkout](../checkout/README.md)

What a delivery address is. The checkout's address step, Pay and the account's saved addresses all use it.

## How it works
- `core/definitions/addressFields.ts`: the countries served (Poland) and each field's label, longest value, autofill name and hint. Both address forms draw their fields from it with `platform/design/ui/Field.tsx`.
- `core/rules/readAddress.ts`: cleans an address, or names the first field that is surely wrong: empty, too long, a phone without 9 to 15 digits, a country not served, a postal code that is not five digits.
- No street register is asked. The public TERYT service refused 24 of 28 real addresses, because the first of the 25 places called Warszawa is not the capital. A corrected query still missed 14 of 24.

## Proofs
- `npm run proof:checkout`: `save` (the address step) and `wiring` (Pay) in `tests/checkout/`.
