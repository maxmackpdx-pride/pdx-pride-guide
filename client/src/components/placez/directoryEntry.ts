// Map bookmarks own ?place= themselves. A directory detail, on the other
// hand, should be resolved even when the list is filtered or paginated.
export function directorySelection(path: string, params: URLSearchParams): number | null {
  const route = path.replace(/\/+$/, "") || "/";
  const canonical = /^\/directory\/(\d+)(?:\/[^/]+)?$/.exec(route);
  const drawer = (route === "/" || route === "/b") && params.get("drawer") === "placez";
  const value = canonical?.[1] ?? (route === "/directory" || drawer ? params.get("place") : null);
  if (!value || !/^\d+$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function directoryBrowseHref(params: URLSearchParams) {
  const browse = new URLSearchParams({drawer: "placez"});
  for (const key of ["type", "q"]) {
    const value = params.get(key);
    if (value) browse.set(key, value);
  }
  return "/b?" + browse;
}
