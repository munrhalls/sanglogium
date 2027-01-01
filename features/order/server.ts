import 'server-only';
// Server door: the old Sanity order record. Guest-order merge and anonymisation.
export { anonymizeUserOrders } from './adapters/sanity/anonymizeUserOrders';
export { mergeGuestOrdersByEmail as mergeGuestOrders } from './adapters/sanity/mergeGuestOrders';
