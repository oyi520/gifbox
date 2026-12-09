export async function tokensMatch(provided: string, expected: string): Promise<boolean> {
  const encoder = new TextEncoder();
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const left = new Uint8Array(providedHash);
  const right = new Uint8Array(expectedHash);
  // Workers implement timingSafeEqual. Node's webcrypto build in this repo does not, so the
  // fixed-length SHA-256 digests fall back to a branch-free XOR.
  if (typeof crypto.subtle.timingSafeEqual === "function") return crypto.subtle.timingSafeEqual(left, right);
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) diff |= left[index] ^ right[index];
  return diff === 0;
}

export function bearer(request: Request): string {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S{1,500})$/i.exec(header);
  return match?.[1] ?? "";
}

export async function adminStatus(
  expectedRaw: string | undefined,
  request: Request,
): Promise<"ok" | "bad" | "unset"> {
  const expected = (expectedRaw ?? "").trim();
  if (!expected) return "unset";
  const provided = bearer(request);
  const match = await tokensMatch(provided, expected);
  return match ? "ok" : "bad";
}
