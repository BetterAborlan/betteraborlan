import { hotlines } from '@/data/hotlines';

// A self-contained page (no scripts, stylesheets or fonts to fetch) that
// public/sw.js caches and shows when a page load fails without a connection.
export const dynamic = 'force-static';

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function GET() {
  const items = hotlines
    .map(({ label, numbers }) => {
      const links = numbers
        ? numbers.map((n) => `<a href="tel:${n.replace(/[^\d+]/g, '')}">${escape(n)}</a>`).join('')
        : '<span>Not available</span>';
      return `<li><h2>${escape(label)}</h2>${links}</li>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Aborlan Emergency Hotlines</title>
<style>
body{margin:0 auto;max-width:480px;padding:24px 16px;font:16px/1.5 system-ui,sans-serif;background:#fff;color:#14143c}
h1{font-size:1.5rem;margin:0 0 4px}
ul{list-style:none;padding:0}
li{border-top:1px solid #ddd;padding:12px 0}
h2{font-size:1rem;margin:0 0 4px}
a{display:block;padding:8px 0;font-size:1.25rem;font-weight:700;color:#2a2a8c}
</style>
</head>
<body>
<h1>Emergency Hotlines</h1>
<p>Aborlan, Palawan. You are offline or the site cannot be reached. Tap a number to call.<br>
<em>Walang koneksyon. Pindutin ang numero para tumawag.</em></p>
<ul>${items}</ul>
<p><a href="/">Try again</a></p>
</body>
</html>`;

  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
