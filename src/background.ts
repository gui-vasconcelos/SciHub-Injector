import {browserApi} from './core/browser-api';
import config from '../config/config.json';

const hubOrigin = new URL(config.scihubUrl).origin;
const pdfOrigins = new Set([hubOrigin, 'https://sci.bban.top']);
const confirmed = new Map<string, string>();

function pdfUrl(value: string, base: string): string | undefined {
  const url = new URL(value.replace(/&amp;/g, '&'), base);
  return pdfOrigins.has(url.origin) && !url.username && !url.password ? url.href : undefined;
}

function findPdf(html: string, base: string): string | undefined {
  const tags = html.match(/<(?:meta|iframe|embed|object|a)\b[^>]*>/gi) || [];
  for (const tag of tags) {
    const metadata = /\bname\s*=\s*["\x27]citation_pdf_url["\x27]/i.test(tag);
    const viewer = /^<(?:iframe|embed|object)\b/i.test(tag);
    const attribute = metadata ? "content" : viewer ? "(?:src|data)" : "href";
    const value = tag.match(new RegExp("\\s" + attribute + "\\s*=\\s*([\"\x27])([^\"]*?)\\1", "i"))?.[2];
    if (!value) continue;
    const declaredPdf = viewer && /\s(?:id\s*=\s*["\x27]pdf|type\s*=\s*["\x27]application\/pdf)["\x27]/i.test(tag);
    if (!metadata && !declaredPdf && !/\.pdf(?:[?#]|$)/i.test(value)) continue;
    try {
      const candidate = pdfUrl(value, base);
      if (candidate) return candidate;
    } catch {
      // An invalid link does not rule out other PDF references.
    }
  }
}

async function check(doi: string, useSession = false) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    return await inspectArticle(doi, controller.signal, useSession);
  } finally {
    clearTimeout(timeout);
  }
}

function isVerificationPage(html: string): boolean {
  const title = html.match(/<title\b[^>]*>([^<]+)<\/title>/i)?.[1] || "";
  return /проверка на робота|robot check|verify (?:that )?you are human|just a moment/i.test(title);
}

async function inspectArticle(doi: string, signal: AbortSignal, useSession: boolean) {
  const article = new URL(doi.split('/').map(encodeURIComponent).join('/'), hubOrigin + '/');
  const response = await fetch(article.href, {signal, credentials: useSession ? 'include' : 'omit'});
  if ((!response.ok && ![403, 404, 429, 503].includes(response.status)) || new URL(response.url).origin !== hubOrigin) return 'unknown';

  let candidate = response.url;
  let pdf = response;
  if (!response.headers.get('content-type')?.includes('application/pdf')) {
    const html = await response.text();
    if (isVerificationPage(html)) return "challenge";
    candidate = findPdf(html, response.url);
    if (!candidate) {
      const title = html.match(/<title\b[^>]*>([^<]+)<\/title>/i)?.[1].trim();
      return title === 'Sci-Hub: статьи по запросу не найдены' || /^(?:Sci-Hub:\s*)?(?:no articles found|article not found)$/i.test(title || '')
        ? 'unavailable' : 'unknown';
    }
    pdf = await fetch(candidate, {
      signal,
      credentials: useSession && new URL(candidate).origin === hubOrigin ? 'include' : 'omit',
      headers: {Range: 'bytes=0-4'},
    });
  }

  if (pdf !== response && pdfUrl(pdf.url, response.url) && pdf.headers.get("content-type")?.includes("text/html")) {
    return isVerificationPage(await pdf.text()) ? "challenge" : "unknown";
  }

  if (!pdf.ok || !pdfUrl(pdf.url, response.url) || !pdf.body) {
    await pdf.body?.cancel();
    return 'unknown';
  }
  const reader = pdf.body.getReader();
  let prefix = '';
  try {
    while (prefix.length < 5) {
      const chunk = await reader.read();
      if (chunk.done) break;
      prefix += new TextDecoder().decode(chunk.value.slice(0, 5 - prefix.length));
    }
  } finally {
    await reader.cancel();
  }
  if (prefix !== '%PDF-') return 'unknown';
  confirmed.set(doi, pdf.url);
  if (confirmed.size > 100) confirmed.delete(confirmed.keys().next().value);
  return 'available';
}

async function findOpenAccess(doi: string): Promise<{state: "open-access"; url: string; pdf: boolean} | undefined> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const endpoint = "https://api.openalex.org/works/https://doi.org/" + doi.split("/").map(encodeURIComponent).join("/");
    const response = await fetch(endpoint + "?select=best_oa_location", {signal: controller.signal, credentials: "omit"});
    if (!response.ok) return;
    const {best_oa_location: location} = await response.json();
    if (location?.is_oa !== true) return;
    for (const [value, pdf] of [[location.pdf_url, true], [location.landing_page_url, false]] as [unknown, boolean][]) {
      if (typeof value !== "string") continue;
      try {
        const url = new URL(value);
        if (url.protocol === "https:" && !url.username && !url.password) {
          return {state: "open-access", url: url.href, pdf};
        }
      } catch {
        // A malformed PDF link can still have a usable repository page.
      }
    }
  } finally {
    clearTimeout(timeout);
  }
}

browserApi.runtime.onMessage.addListener((message, _sender, reply) => {
  if (!message || typeof message.doi !== 'string' || !/^10\.\d{4,9}\/\S+$/i.test(message.doi)) return;
  const doi = message.doi;
  if (message.type === 'check-pdf') {
    const lookup = async () => {
      const state = await check(doi, message.useSession === true).catch(() => 'unknown');
      if (state !== 'unknown' && state !== 'challenge') return state;
      return (await findOpenAccess(doi).catch(() => undefined)) || state;
    };
    lookup().then(reply, () => reply('unknown'));
    return true;
  }
  if (message.type === 'download-pdf') {
    const download = async () => {
      if (!confirmed.has(doi)) await check(doi, message.useSession === true);
      const url = confirmed.get(doi);
      if (!url) return reply(false);
      browserApi.downloads.download({url}, id => reply(!browserApi.runtime.lastError && id !== undefined));
    };
    download().catch(() => reply(false));
    return true;
  }
});
