import { XMLParser } from 'fast-xml-parser';
import { makeExternalKey, normalizeDoi, stripHtml, toIsoDate, USER_AGENT } from './normalize.js';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  trimValues: true,
  parseTagValue: false
});

function asArray(val) {
  if (!val) return [];
  return Array.isArray(val) ? val : [val];
}

function textOf(val) {
  if (val == null) return '';
  if (typeof val === 'string' || typeof val === 'number') return String(val);
  if (typeof val === 'object') {
    if (typeof val['#text'] === 'string') return val['#text'];
    if (typeof val['@_href'] === 'string') return val['@_href'];
  }
  return '';
}

function extractLink(entry) {
  if (typeof entry.link === 'string') return entry.link;
  const links = asArray(entry.link);
  const alt = links.find((l) => l && (l['@_rel'] === 'alternate' || !l['@_rel']));
  return textOf(alt || links[0] || entry.guid || entry.id);
}

function extractDoiFromItem(item, url) {
  const candidates = [
    item['prism:doi'],
    item['dc:identifier'],
    item.doi,
    url
  ];
  for (const c of candidates) {
    const raw = textOf(c);
    const match = raw.match(/10\.\d{4,9}\/[-._;()/:A-Za-z0-9]+/);
    if (match) return normalizeDoi(match[0]);
  }
  return '';
}

export function parseFeedXml(xmlText, fallbackJournal = '') {
  if (!xmlText || !String(xmlText).trim()) {
    throw new Error('Feed XML vazio');
  }

  let parsed;
  try {
    parsed = parser.parse(xmlText);
  } catch (err) {
    throw new Error(`XML inválido: ${err.message}`);
  }

  // RSS 2.0
  if (parsed?.rss?.channel) {
    const channel = parsed.rss.channel;
    const journalTitle = stripHtml(textOf(channel.title)) || fallbackJournal;
    const items = asArray(channel.item);
    return items
      .map((item) => {
        const title = stripHtml(textOf(item.title));
        if (!title) return null;
        const url = extractLink(item);
        const doi = extractDoiFromItem(item, url);
        const authors = asArray(item['dc:creator'] || item.author)
          .map((a) => stripHtml(textOf(a)))
          .filter(Boolean)
          .join(', ');
        const abstract = stripHtml(
          textOf(item['content:encoded'] || item.description || item.summary)
        );
        const published_at = toIsoDate(
          textOf(item.pubDate || item['dc:date'] || item['prism:publicationDate'])
        );
        return {
          external_key: makeExternalKey({ doi, url, title }),
          title,
          authors,
          journal: journalTitle,
          published_at,
          abstract,
          url: url || (doi ? `https://doi.org/${doi}` : ''),
          doi,
          source_name: 'RSS'
        };
      })
      .filter(Boolean);
  }

  // RDF / RSS 1.0 (comum em Taylor & Francis / revistas acadêmicas)
  const rdf = parsed?.['rdf:RDF'] || parsed?.RDF;
  if (rdf) {
    const journalTitle = stripHtml(textOf(rdf.channel?.title)) || fallbackJournal;
    const items = asArray(rdf.item);
    return items
      .map((item) => {
        const title = stripHtml(textOf(item.title));
        if (!title) return null;
        const url = extractLink(item) || textOf(item['@_rdf:about']);
        const doi = extractDoiFromItem(item, url);
        const authors = asArray(item['dc:creator'])
          .map((a) => stripHtml(textOf(a)))
          .filter(Boolean)
          .join(', ');
        const abstract = stripHtml(textOf(item.description || item['content:encoded']));
        const published_at = toIsoDate(
          textOf(item['dc:date'] || item['prism:publicationDate'] || item.pubDate)
        );
        return {
          external_key: makeExternalKey({ doi, url, title }),
          title,
          authors,
          journal: stripHtml(textOf(item['prism:publicationName'])) || journalTitle,
          published_at,
          abstract,
          url: url || (doi ? `https://doi.org/${doi}` : ''),
          doi,
          source_name: 'RSS'
        };
      })
      .filter(Boolean);
  }

  // Atom
  if (parsed?.feed) {
    const feed = parsed.feed;
    const journalTitle = stripHtml(textOf(feed.title)) || fallbackJournal;
    const entries = asArray(feed.entry);
    return entries
      .map((entry) => {
        const title = stripHtml(textOf(entry.title));
        if (!title) return null;
        const url = extractLink(entry);
        const doi = extractDoiFromItem(entry, url);
        const authors = asArray(entry.author)
          .map((a) => stripHtml(textOf(a?.name ?? a)))
          .filter(Boolean)
          .join(', ');
        const abstract = stripHtml(textOf(entry.summary || entry.content));
        const published_at = toIsoDate(textOf(entry.published || entry.updated));
        return {
          external_key: makeExternalKey({ doi, url, title }),
          title,
          authors,
          journal: journalTitle,
          published_at,
          abstract,
          url: url || (doi ? `https://doi.org/${doi}` : ''),
          doi,
          source_name: 'Atom'
        };
      })
      .filter(Boolean);
  }

  throw new Error('Formato de feed RSS/Atom não reconhecido');
}

export async function fetchRssFeed(url, { fallbackJournal = '', fetchImpl = fetch } = {}) {
  const res = await fetchImpl(url, {
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8'
    },
    signal: AbortSignal.timeout(12000)
  });

  if (!res.ok) {
    throw new Error(`RSS HTTP ${res.status}`);
  }

  const xml = await res.text();
  return parseFeedXml(xml, fallbackJournal).slice(0, 30);
}
