import {BasePageInjector} from './base-page-injector';
import {browserApi} from './browser-api';

export class PdfPageInjector extends BasePageInjector {
  protected injectIfValid(): void {
    const target = this.target as HTMLElement;
    const doi = this.doi as string;
    if (target.querySelector(':scope > [data-scihub-pdf]')) return;

    const control = document.createElement('span');
    control.dataset.scihubPdf = '';
    control.style.cssText = 'position:fixed;right:32px;right:calc(32px + env(safe-area-inset-right, 0px));top:50%;transform:translateY(-50%);z-index:2147483647;display:inline-flex';
    control.setAttribute('aria-live', 'polite');
    target.append(control);
    this.check(control, doi);
  }

  private check(control: HTMLElement, doi: string, useSession = false): void {
    this.render(control, 'pending', doi, 'Checking Sci-Hub');
    browserApi.runtime.sendMessage({type: 'check-pdf', doi, useSession}, state => {
      const result = state as {state?: string; url?: string; pdf?: boolean} | undefined;
      if (browserApi.runtime.lastError || !state) {
        this.render(control, 'unknown', doi, 'Sci-Hub check failed: extension unavailable');
      } else if (result?.state === 'open-access' && typeof result.url === 'string') {
        this.render(control, 'open-access', doi, result.pdf ? 'Open access PDF via OpenAlex' : 'Open access copy via OpenAlex', false, result.url);
      } else if (state === 'challenge') {
        this.render(control, 'challenge', doi, 'Sci-Hub requires human verification');
      } else if (state === 'available') {
        this.render(control, 'available', doi, 'Download via Sci-Hub', useSession);
      } else if (state === 'unavailable') {
        this.render(control, 'unavailable', doi, 'Article unavailable on Sci-Hub');
      } else {
        this.render(control, 'unknown', doi, 'Sci-Hub availability unknown');
      }
    });
  }

  private render(
    container: HTMLElement,
    state: 'pending' | 'available' | 'unavailable' | 'unknown' | 'challenge' | 'open-access',
    doi: string,
    label: string,
    useSession = false,
    openAccessUrl?: string
  ): void {
    const button = state === 'available' ? document.createElement('button') : null;
    const searchLink = state === 'challenge' || state === 'unavailable' || state === 'unknown'
      ? document.createElement('a') : null;
    const openAccessLink = openAccessUrl ? document.createElement('a') : null;
    const circle = button || searchLink || openAccessLink || document.createElement('span');
    circle.style.cssText = [
      'position:relative', 'display:inline-grid', 'place-items:center', 'box-sizing:border-box',
      'width:72px', 'height:72px', 'padding:0', 'border-radius:50%', 'border:1px solid #c8cdd2',
      'background:#fff', 'vertical-align:middle', 'flex:none',
      'box-shadow:0 6px 16px rgba(0,0,0,.28)',
    ].join(';');
    const actionLabel = searchLink ? label + ' — search manually on Sci-Hub' : label;
    circle.title = actionLabel + ' (' + doi + ')';
    circle.setAttribute('aria-label', actionLabel);

    const crow = document.createElement('img');
    crow.src = this.config.sciHubIcon;
    crow.width = crow.height = 54;
    crow.alt = '';
    crow.style.cssText = 'width:54px;height:54px;object-fit:contain;border-radius:50%;pointer-events:none';
    circle.append(crow);

    const badge = document.createElement('span');
    badge.setAttribute('aria-hidden', 'true');
    badge.style.cssText = [
      'position:absolute', 'right:-3px', 'bottom:-3px', 'display:grid', 'place-items:center',
      'width:31px', 'height:31px', 'box-sizing:border-box', 'border:2px solid #fff',
      'border-radius:50%', 'color:#fff', 'font:bold 22px/1 system-ui,sans-serif',
    ].join(';');
    circle.append(badge);

    if (button) {
      badge.textContent = '↓';
      badge.style.backgroundColor = '#145d75';
      button.type = 'button';
      button.style.cursor = 'pointer';
      button.onclick = () => {
        button.disabled = true;
        browserApi.runtime.sendMessage({type: 'download-pdf', doi, useSession}, success => {
          button.disabled = false;
          const text = !browserApi.runtime.lastError && success ? label : 'Retry Sci-Hub download';
          button.title = text + ' (' + doi + ')';
          button.setAttribute('aria-label', text);
        });
      };
    } else if (openAccessLink) {
      openAccessLink.href = openAccessUrl;
      openAccessLink.target = '_blank';
      openAccessLink.rel = 'noopener noreferrer';
      badge.textContent = '↗';
      badge.style.backgroundColor = '#287044';
    } else {
      if (searchLink) {
        const article = new URL(document.location.href);
        article.hash = '';
        const search = new URL('/', this.config.scihubUrl);
        search.hash = new URLSearchParams({'scihub-injector-article': article.href}).toString();
        searchLink.href = search.href;
        searchLink.target = '_blank';
        searchLink.rel = 'noopener noreferrer';
        searchLink.onclick = () => {
          window.addEventListener('focus', () => this.check(container, doi, true), {once: true});
        };
      } else {
        circle.setAttribute('role', 'img');
      }
      if (state === 'unavailable') {
        const tear = document.createElement('span');
        tear.setAttribute('aria-hidden', 'true');
        tear.style.cssText = 'position:absolute;top:23px;left:41px;width:9px;height:12px;background:#168ed4;border:1px solid #fff;border-radius:65% 35% 65% 65%;transform:rotate(-28deg)';
        circle.append(tear);
        badge.textContent = '×';
        badge.style.backgroundColor = '#b5142d';
      } else {
        badge.textContent = state === 'pending' ? '…' : '?';
        badge.style.backgroundColor = '#555e68';
      }
    }
    container.replaceChildren(circle);
  }
}
