export type Route =
  | { name: "library"; slug: string }
  | { name: "search" }
  | { name: "convert" }
  | { name: "admin" }
  | { name: "detail"; id: string }
  | { name: "missing" };

export function parseRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return { name: "library", slug: "" };
  if (path === "/search") return { name: "search" };
  if (path === "/convert") return { name: "convert" };
  if (path === "/admin") return { name: "admin" };
  const category = /^\/c\/([a-z0-9-]{1,40})$/.exec(path);
  if (category) return { name: "library", slug: category[1] };
  const gif = /^\/g\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/.exec(path);
  if (gif) return { name: "detail", id: gif[1] };
  return { name: "missing" };
}
