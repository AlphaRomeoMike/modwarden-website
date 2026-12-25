/* ModWarden website analytics. The Google tag (GA4) is loaded only when the visitor's choice allows it.
   Events and their parameters are documented in ANALYTICS.md at the root of the repository.

   Rules:
   - Global Privacy Control or Do Not Track on: never loaded.
   - A saved choice ("mw-analytics" in localStorage) is always respected.
   - No saved choice: visitors in a European time zone are asked first; elsewhere it loads, and the
     privacy page has the switch to turn it off.
   - Advertising signals are always denied. No personal data is sent in any event. */
(function () {
  'use strict';

  var TAG = document.documentElement.getAttribute('data-google-tag') || '';
  var KEY = 'mw-analytics';
  var host = window.location.hostname;
  var local = host === 'localhost' || host === '127.0.0.1' || host === '';
  var testing = /[?&]analytics=test(&|$)/.test(window.location.search);
  var signal = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1';
  var loaded = false;

  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }

  function saved() { try { return window.localStorage.getItem(KEY); } catch (e) { return null; } }
  function save(value) { try { window.localStorage.setItem(KEY, value); } catch (e) {} }

  function european() {
    try {
      var zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      return /^(Europe\/|Arctic\/Longyearbyen|Atlantic\/(Azores|Canary|Faroe|Madeira|Reykjavik))/.test(zone);
    } catch (e) { return true; }
  }

  /* "granted", "denied" or "ask" */
  function choice() {
    if (!TAG || (local && !testing)) return 'denied';
    if (signal) return 'denied';
    var value = saved();
    if (value === 'granted' || value === 'denied') return value;
    return european() ? 'ask' : 'granted';
  }

  function load() {
    if (loaded || !TAG) return;
    loaded = true;
    gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
    gtag('set', { allow_google_signals: false, allow_ad_personalization_signals: false });
    gtag('js', new Date());
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(TAG);
    document.head.appendChild(script);
  }

  function forget() {
    gtag('consent', 'update', { analytics_storage: 'denied' });
    var parts = host.split('.');
    var domains = ['', host, '.' + host, '.' + parts.slice(-2).join('.')];
    document.cookie.split(';').forEach(function (pair) {
      var name = pair.split('=')[0].trim();
      if (name.indexOf('_ga') !== 0) return;
      domains.forEach(function (domain) {
        document.cookie = name + '=; Max-Age=0; path=/' + (domain ? '; domain=' + domain : '');
      });
    });
  }

  function track(name, params) {
    if (!loaded) return;
    gtag('event', name, params || {});
  }

  /* ---- The visitor's choice: the bar (when asked) and the switch on the privacy page ---- */
  var bar = document.getElementById('consent');
  var status = document.querySelector('[data-analytics-status]');
  var toggle = document.querySelector('[data-analytics-toggle]');

  function render() {
    var now = choice();
    if (bar) bar.hidden = now !== 'ask';
    if (status) {
      status.textContent = signal ? 'Analytics is off because your browser sends a do-not-track or Global Privacy Control signal.'
        : now === 'granted' ? 'Analytics is on for this browser.'
        : now === 'ask' ? 'Analytics is off until you allow it.'
        : 'Analytics is off for this browser.';
    }
    if (toggle) {
      toggle.hidden = signal || !TAG;
      toggle.textContent = now === 'granted' ? 'Turn analytics off' : 'Allow analytics';
      toggle.setAttribute('data-next', now === 'granted' ? 'denied' : 'granted');
    }
  }

  function decide(value) {
    save(value);
    if (value === 'granted') load(); else if (loaded) forget();
    render();
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-consent], [data-analytics-toggle]') : null;
    if (!el) return;
    decide(el.getAttribute('data-consent') || el.getAttribute('data-next'));
  });

  if (choice() === 'granted') load();
  render();

  /* ---- Events ---- */
  /* Any element with data-ev="<event name>" and optional data-ev-params='{"key":"value"}'. */
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-ev]') : null;
    if (!el) return;
    var params = {};
    try { params = JSON.parse(el.getAttribute('data-ev-params') || '{}'); } catch (err) {}
    if (el.href) params.link_url = el.href;
    params.link_text = (el.textContent || '').trim().slice(0, 100);
    track(el.getAttribute('data-ev'), params);
  });

  document.addEventListener('mw:tab', function (e) { track('select_content', { content_type: e.detail.type, content_id: e.detail.id }); });
  document.addEventListener('mw:copy', function (e) { track('copy_command', { snippet_id: e.detail.id }); });
  document.addEventListener('mw:seal', function () { track('seal_again', {}); });
  document.addEventListener('toggle', function (e) {
    var el = e.target;
    if (el && el.matches && el.matches('details.qa') && el.open) track('faq_open', { question_id: el.id });
  }, true);

  if (document.body && document.body.getAttribute('data-page') === 'not-found') {
    track('page_not_found', { missing_path: window.location.pathname });
  }
})();
