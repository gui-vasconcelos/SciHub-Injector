import {PageAnalyzerInterface} from './page-analyzer.interface';

function readDOI(value: string | undefined): string | undefined {
  if (!value) return;
  try {
    return decodeURIComponent(value)
      .trim()
      .match(/(?:^|\/|doi:\s*)(10\.\d{4,9}\/[^\s?#]+)$/i)?.[1];
  } catch {
    // A malformed URL should not prevent reading the other DOI sources.
  }
}

export class PdfPageAnalyzer implements PageAnalyzerInterface {
  getDOI(): string | undefined {
    const names = ['citation_doi', 'prism.doi', 'dc.identifier', 'dc.identifier.doi', 'doi'];
    for (const name of names) {
      const value = document.querySelector<HTMLMetaElement>('meta[name="' + name + '" i]')?.content;
      const doi = readDOI(value);
      if (doi) return doi;
    }

    const query = new URLSearchParams(location.search);
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    const link = document.querySelector<HTMLAnchorElement>(
      'a.doi[href*="doi.org/"], .dx-doi a[href*="doi.org/"], .stats-document-abstract-doi a[href*="doi.org/"]'
    );
    return readDOI(location.pathname) ||
      readDOI(query.get('doi') || query.get('id') || undefined) ||
      readDOI(canonical ? new URL(canonical.href).pathname : undefined) ||
      readDOI(link?.href);
  }

  getTargetHTML(): HTMLElement {
    return document.body;
  }
}
