import type { CategoryRow, GifRow } from "./db";

export type PublicCategory = {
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

export function presentCategory(row: CategoryRow): PublicCategory {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    blurb: row.blurb,
    sensitive: row.sensitive === 1,
    sortOrder: row.sort_order,
  };
}

export function presentGif(row: GifRow, lockSensitive: boolean): PublicGif {
  const sensitive = row.sensitive === 1;
  const locked = sensitive && lockSensitive;
  const uploaded = row.source === "upload";
  const media = `/api/gifs/${row.id}/media`;
  const poster = `/api/gifs/${row.id}/poster`;
  const gifUrl = locked ? "" : uploaded ? media : row.remote_url || "";
  const previewUrl = locked ? "" : row.preview_url || gifUrl;
  const posterUrl = locked ? "" : uploaded ? (row.poster_url ? poster : "") : row.poster_url || "";
  return {
    id: row.id,
    title: row.title,
    tags: row.tags,
    categoryId: row.category_id,
    categorySlug: row.slug,
    categoryName: row.category_name,
    sensitive,
    locked,
    source: row.source,
    provider: row.provider,
    previewUrl,
    posterUrl,
    gifUrl,
    pageUrl: locked ? "" : row.page_url || "",
    width: row.width ?? 0,
    height: row.height ?? 0,
    rating: row.rating ?? "",
    createdAt: row.created_at,
    authorName: row.author_name ?? "",
    submitted: row.submitted === 1,
  };
}
