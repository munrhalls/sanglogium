const day = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Europe/Warsaw" });

// The day an order was placed, in Poland: the server's own clock runs on UTC and changes the day an hour or two later.
export const orderDate = (placedAt: string) => day.format(new Date(placedAt));
