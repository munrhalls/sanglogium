// Client door: the address, its form fields, the countries served, and the one rule that reads an address.
export { ADDRESS_FIELDS, REGIONS } from './core/definitions/addressFields';
export { readAddress } from './core/rules/readAddress';
export type { Address, AddressReading } from './core/types/addressTypes';
