/** The version number a page was published with. */
export const versionIn = (html: string) => /data-v="([^"]+)"/.exec(html)?.[1];

/**
 * GitHub Pages lets phones reuse a saved page for ten minutes, and an icon on the home screen has
 * no reload button. So fetch the page past the saved copy, and restart if it is a newer build.
 */
export async function updateIfOld(idle: () => boolean) {
  const mine = document.getElementById('version')?.dataset.v;
  try {
    const page = await fetch(location.pathname + location.search, { cache: 'reload' });
    const latest = page.ok ? versionIn(await page.text()) : undefined;
    // Try each version once, so a phone that keeps getting the old page can't restart forever.
    if (!mine || !latest || latest === mine || !idle() || sessionStorage.getItem('hc-update') === latest) return;
    sessionStorage.setItem('hc-update', latest);
    location.reload();
  } catch { /* offline: keep playing this version */ }
}
