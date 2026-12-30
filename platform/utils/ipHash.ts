// One IPv6 user can rotate through a whole /64, so it counts as one address. IPv4 stays whole.
export function network(ip: string): string {
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("%")[0].split("::");
  let groups = head ? head.split(":") : [];
  if (tail !== undefined) {
    const last = tail ? tail.split(":") : [];
    const zeros = Math.max(0, 8 - groups.length - last.length);
    groups = [...groups, ...Array<string>(zeros).fill("0"), ...last];
  }
  return groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(":");
}

// Lowercase hex HMAC-SHA-256, so the database never holds an IP.
export async function hashIp(secret: string, ip: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(network(ip)));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}
