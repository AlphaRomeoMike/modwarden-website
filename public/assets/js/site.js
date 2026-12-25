/* ModWarden website behaviour: tabs, copy buttons and the encryption sample.
   Everything here is optional: with scripts off, every tab panel and the sample stay readable. */
(function () {
  'use strict';

  function announce(target, name, detail) {
    target.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: detail }));
  }

  /* ---- Tabs (WAI-ARIA tabs pattern): arrow keys, Home and End move between tabs ---- */
  document.querySelectorAll('[data-tabs]').forEach(function (root) {
    var tabs = Array.prototype.slice.call(root.querySelectorAll('[role="tab"]'));
    var panels = tabs.map(function (tab) { return document.getElementById(tab.getAttribute('aria-controls')); });

    function select(index, opts) {
      tabs.forEach(function (tab, i) {
        var on = i === index;
        tab.setAttribute('aria-selected', on ? 'true' : 'false');
        tab.tabIndex = on ? 0 : -1;
        panels[i].classList.toggle('is-active', on);
      });
      if (opts && opts.focus) tabs[index].focus();
      if (opts && opts.user) announce(root, 'mw:tab', { type: root.getAttribute('data-tabs'), id: tabs[index].getAttribute('data-tab') });
    }

    tabs.forEach(function (tab, i) {
      tab.addEventListener('click', function () { select(i, { user: true }); });
      tab.addEventListener('keydown', function (e) {
        var last = tabs.length - 1;
        var next = -1;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = i === last ? 0 : i + 1;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = i === 0 ? last : i - 1;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = last;
        if (next > -1) { e.preventDefault(); select(next, { focus: true, user: true }); }
      });
    });

    /* A link such as /apps/#android opens that tab. */
    function fromHash() {
      var id = window.location.hash.slice(1);
      if (!id) return;
      tabs.forEach(function (tab, i) { if (tab.getAttribute('data-tab') === id) select(i); });
    }
    fromHash();
    window.addEventListener('hashchange', fromHash);
  });

  /* ---- Copy buttons ---- */
  document.addEventListener('click', function (e) {
    var button = e.target.closest ? e.target.closest('[data-copy]') : null;
    if (!button || !navigator.clipboard) return;
    var source = document.getElementById(button.getAttribute('data-copy'));
    if (!source) return;
    navigator.clipboard.writeText(source.textContent.trim()).then(function () {
      var label = button.textContent;
      button.textContent = 'Copied';
      window.setTimeout(function () { button.textContent = label; }, 1600);
      announce(button, 'mw:copy', { id: button.getAttribute('data-copy') });
    }).catch(function () {});
  });

  /* ---- The sealed sample: a login encrypted here, in the browser, the way Bitwarden apps store it ----
     AES-256-CBC with an HMAC-SHA256 tag, written as "2.<iv>|<ciphertext>|<mac>". The key is random and
     thrown away; nothing is sent anywhere. */
  var out = document.querySelector('[data-seal-out]');
  var again = document.querySelector('[data-seal-again]');
  var subtle = window.crypto && window.crypto.subtle;
  if (out && subtle) {
    var sample = { name: 'GitHub', username: 'demo@modwarden.app', password: 'correct-horse-battery-staple', totp: 'JBSWY3DPEHPK3PXP' };
    var encoder = new TextEncoder();
    var b64 = function (bytes) { return window.btoa(String.fromCharCode.apply(null, new Uint8Array(bytes))); };

    var seal = function () {
      var encRaw = window.crypto.getRandomValues(new Uint8Array(32));
      var macRaw = window.crypto.getRandomValues(new Uint8Array(32));
      return Promise.all([
        subtle.importKey('raw', encRaw, { name: 'AES-CBC' }, false, ['encrypt']),
        subtle.importKey('raw', macRaw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
      ]).then(function (keys) {
        var one = function (text) {
          var iv = window.crypto.getRandomValues(new Uint8Array(16));
          return subtle.encrypt({ name: 'AES-CBC', iv: iv }, keys[0], encoder.encode(text)).then(function (ct) {
            var signed = new Uint8Array(iv.length + ct.byteLength);
            signed.set(iv, 0);
            signed.set(new Uint8Array(ct), iv.length);
            return subtle.sign('HMAC', keys[1], signed).then(function (mac) { return '2.' + b64(iv) + '|' + b64(ct) + '|' + b64(mac); });
          });
        };
        return Promise.all([one(sample.name), one(sample.username), one(sample.password), one(sample.totp)]);
      }).then(function (c) {
        out.textContent = JSON.stringify({ type: 1, name: c[0], login: { username: c[1], password: c[2], totp: c[3] } }, null, 2);
      });
    };

    seal().catch(function () {});
    if (again) again.addEventListener('click', function () {
      seal().then(function () { announce(again, 'mw:seal', {}); }).catch(function () {});
    });
  }
})();
