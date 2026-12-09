export type SafetyCap = "pg-13" | "r";

export type ResolvedRating = {
  label: SafetyCap;
  giphy: SafetyCap;
  // KLIPY follows the old Tenor contentfilter scale:
  // high = G, medium = G/PG, low = up to PG-13, off = up to R.
  // "high" is the strictest setting, not a more explicit one.
  // We always send a filter. Mature mode uses "off" (platform R), never an omitted filter.
  klipy: "low" | "off";
};

export function resolveRating(mature: boolean): ResolvedRating {
  if (mature) return { label: "r", giphy: "r", klipy: "off" };
  return { label: "pg-13", giphy: "pg-13", klipy: "low" };
}

const RANK: Record<string, number> = { g: 0, pg: 1, "pg-13": 2, r: 3 };

export function ratingAllowed(rating: string | undefined, cap: SafetyCap, requireRating: boolean): boolean {
  if (!rating) return !requireRating;
  const value = rating.trim().toLowerCase();
  if (!(value in RANK)) return false;
  return RANK[value] <= RANK[cap];
}

export type ProviderInfo = {
  id: "giphy" | "klipy";
  label: string;
  configured: boolean;
  attribution: string;
};

export function providerStatus(giphyKey: string, klipyKey: string): ProviderInfo[] {
  return [
    {
      id: "giphy",
      label: "GIPHY",
      configured: giphyKey.trim().length > 0,
      attribution: "Powered by GIPHY",
    },
    {
      id: "klipy",
      label: "KLIPY",
      configured: klipyKey.trim().length > 0,
      attribution: "Powered by KLIPY",
    },
  ];
}
