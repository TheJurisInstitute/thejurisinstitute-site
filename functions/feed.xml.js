// RSS feed of the latest blog articles, built from the cards on /blog/ at request time.
// Used by the MailerLite weekly RSS email. No maintenance needed: publishing an article
// (which adds its card to blog/index.html) adds it to the feed.
const SITE = 'https://thejurisinstitute.com';
const MONTHS = {January:0,February:1,March:2,April:3,May:4,June:5,July:6,August:7,September:8,October:9,November:10,December:11};
const decode = (s) => s.replace(/&rarr;/g, '→').replace(/&mdash;/g, '—').replace(/&ndash;/g, '–')
  .replace(/&rsquo;/g, '’').replace(/&lsquo;/g, '‘').replace(/&ldquo;/g, '“').replace(/&rdquo;/g, '”')
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const strip = (s) => decode(s.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();

export async function onRequestGet({ request, env }) {
  const res = await env.ASSETS.fetch(new URL('/blog/', request.url));
  const page = await res.text();
  const items = [];
  const re = /<a\s+href="([^"]+)"\s+class="blog-card">([\s\S]*?)<\/a>/g;
  let m;
  while ((m = re.exec(page)) && items.length < 20) {
    const href = m[1], card = m[2];
    const title = (card.match(/class="blog-card-title">([\s\S]*?)<\/div>/) || [])[1];
    if (!title) continue;
    const excerpt = (card.match(/class="blog-card-excerpt">([\s\S]*?)<\/p>/) || [])[1] || '';
    const category = (card.match(/class="blog-card-category">([\s\S]*?)<\/span>/) || [])[1] || '';
    const dm = card.match(/<span>\s*([A-Z][a-z]+) (\d{1,2}), (\d{4})\s*<\/span>/);
    const date = dm && MONTHS[dm[1]] !== undefined ? new Date(Date.UTC(+dm[3], MONTHS[dm[1]], +dm[2], 17, 0, 0)) : null;
    const path = href.startsWith('http') ? href : (href.startsWith('/') ? href : '/blog/' + href);
    const link = path.startsWith('http') ? path : SITE + path.replace(/\.html$/, '');
    items.push({ title: strip(title), excerpt: strip(excerpt), category: strip(category), date, link });
  }
  const latest = items.find((i) => i.date);
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n<channel>\n' +
    '<title>The Juris Institute Blog</title>\n' +
    '<link>' + SITE + '/blog/</link>\n' +
    '<atom:link href="' + SITE + '/feed.xml" rel="self" type="application/rss+xml"/>\n' +
    '<description>Plain-English legal guides on court, business, estate planning and consumer documents from The Juris Institute.</description>\n' +
    '<language>en-us</language>\n' +
    (latest ? '<lastBuildDate>' + latest.date.toUTCString() + '</lastBuildDate>\n' : '') +
    items.map((i) => '<item>\n' +
      '<title>' + esc(i.title) + '</title>\n' +
      '<link>' + esc(i.link) + '</link>\n' +
      '<guid isPermaLink="true">' + esc(i.link) + '</guid>\n' +
      (i.date ? '<pubDate>' + i.date.toUTCString() + '</pubDate>\n' : '') +
      (i.category ? '<category>' + esc(i.category) + '</category>\n' : '') +
      '<description>' + esc(i.excerpt) + '</description>\n' +
      '</item>\n').join('') +
    '</channel>\n</rss>\n';
  return new Response(xml, { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=900' } });
}
