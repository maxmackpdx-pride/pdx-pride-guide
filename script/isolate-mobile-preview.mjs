// Keep the real Express documents, assets and application APIs. Avoid external
// requests, including the resort closures feed that itself contacts third parties.
export async function isolateMobilePreview(page) {
  const origin = new URL(process.env.ZAYLIST_LOCAL_PREVIEW).origin;
  await page.route(url => /^https?:$/.test(url.protocol) &&
    (url.origin !== origin || url.pathname === "/api/outz/closures"),
    route => route.abort("blockedbyclient"));
}
