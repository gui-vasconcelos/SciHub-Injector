const article = new URLSearchParams(location.hash.slice(1)).get('scihub-injector-article');

if (article) {
  // Sci-Hub clears this field in its window.onload handler.
  const fillAfterLoad = () => window.setTimeout(() => {
    const request = document.querySelector<HTMLTextAreaElement>('form textarea#request[name="request"]');
    if (!request || request.value) return;

    try {
      const url = new URL(article);
      if ((url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password) {
        request.value = url.href;
        request.dispatchEvent(new Event('input', {bubbles: true}));
        request.focus();
      }
    } catch {
      // Ignore invalid search handoffs.
    }
  }, 0);

  if (document.readyState === 'complete') {
    fillAfterLoad();
  } else {
    window.addEventListener('load', fillAfterLoad, {once: true});
  }
}
