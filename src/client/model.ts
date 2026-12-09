import type { Route } from "./route";

export type Category = {
  id: string;
  slug: string;
  name: string;
  blurb: string;
  sensitive: boolean;
  sortOrder: number;
};

export type PublicGif = {
  id: string;
  title: string;
  tags: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  sensitive: boolean;
  locked: boolean;
  source: "remote" | "upload";
  provider: string | null;
  previewUrl: string;
  posterUrl: string;
  gifUrl: string;
  pageUrl: string;
  width: number;
  height: number;
  rating: string;
  createdAt: string;
  authorName: string;
  submitted: boolean;
};

export type SearchHit = {
  provider: "giphy" | "klipy";
  providerId: string;
  title: string;
  pageUrl: string;
  gifUrl: string;
  previewUrl: string;
  posterUrl: string;
  width: number;
  height: number;
  rating: string;
};

export type Provider = {
  id: "giphy" | "klipy";
  label: string;
  configured: boolean;
  attribution: string;
};

export type Limits = {
  videoBytes: number;
  gifBytes: number;
  posterBytes: number;
  maxDurationSec: number;
  maxFps: number;
  maxWidth: number;
  maxFrames: number;
  pageSize: number;
};

export type Bootstrap = {
  categories: Category[];
  guestSave: boolean;
  adminConfigured: boolean;
  providers: Provider[];
  limits: Limits;
  policy: { defaultRating: string; matureRating: string; note: string };
};

export type ModalState =
  | null
  | { type: "age" }
  | { type: "save" }
  | { type: "recat"; id: string }
  | { type: "delete"; id: string };

export type LoadStatus = "idle" | "loading" | "ready" | "error";

export type SubmissionItem = {
  id: string;
  title: string;
  tags: string;
  categoryId: string;
  categorySlug: string;
  categoryName: string;
  sensitive: boolean;
  authorName: string;
  source: "remote" | "upload";
  remoteUrl: string;
  width: number;
  height: number;
  bytes: number;
  status: string;
  createdAt: string;
};

export type TrendingArchive = { day: string; count: number };

export type TrendingPayload = {
  day: string | null;
  requestedDay: string | null;
  fallback: boolean;
  today: string;
  items: SearchHit[];
  archive: TrendingArchive[];
  hint?: string;
};

export type AppState = {
  route: Route;
  bootstrap: Bootstrap | null;
  bootError: string;
  token: string;
  ageOk: boolean;
  searchMature: boolean;
  armMature: boolean;
  modal: ModalState;
  libraryQ: string;
  libraryApplied: string;
  libraryItems: PublicGif[];
  libraryTotal: number;
  libraryNext: number | null;
  libraryKey: string;
  libraryStatus: LoadStatus;
  libraryError: string;
  searchProvider: "giphy" | "klipy";
  searchQ: string;
  searchApplied: string;
  searchHits: SearchHit[];
  searchNext: string | null;
  searchKey: string;
  searchStatus: LoadStatus;
  searchError: string;
  searchAttribution: string;
  searchRating: string;
  detail: PublicGif | null;
  detailStatus: LoadStatus;
  detailError: string;
  detailKey: string;
  saveHit: SearchHit | null;
  trending: TrendingPayload | null;
  trendingKey: string;
  trendingStatus: LoadStatus;
  trendingError: string;
  submissions: SubmissionItem[];
  submissionStatus: LoadStatus;
};

export const FALLBACK_LIMITS: Limits = {
  videoBytes: 40 * 1024 * 1024,
  gifBytes: 8 * 1024 * 1024,
  posterBytes: 400 * 1024,
  maxDurationSec: 10,
  maxFps: 15,
  maxWidth: 480,
  maxFrames: 120,
  pageSize: 24,
};
