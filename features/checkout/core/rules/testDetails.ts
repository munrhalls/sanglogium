const contact = { firstName: "Alex", lastName: "Test", email: "alex@example.com", phone: "+48 000 000 000" };
const destination = { city: "Warszawa", street: "Grzybowska", streetNumber: "79", postalCode: "00-844" };

// Read the actual inputs, including autofill and edits made before hydration.
export function missingTestDetails(data: FormData) {
  const hasAddress = Object.keys(destination).some(key => data.get(key));
  const example = hasAddress ? contact : { ...contact, ...destination };
  return Object.entries(example).filter(([key]) => !data.get(key));
}
