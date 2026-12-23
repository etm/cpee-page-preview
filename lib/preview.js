/*
  This file is part of CPEE-PAGE-PREVIEW.

  CPEE-PAGE-PREVIEW is free software: you can redistribute it and/or modify it
  under the terms of the GNU Lesser General Public License as published by the
  Free Software Foundation, either version 3 of the License, or (at your
  option) any later version.

  CPEE-PAGE-PREVIEW is distributed in the hope that it will be useful, but
  WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or
  FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Lesser General Public License
  for more details.

  You should have received a copy of the GNU Lesser General Public License
  along with CPEE-PAGE-PREVIEW (file LICENSE in the main directory). If not,
  see <http://www.gnu.org/licenses/>.
*/

// Shows a page the way cpee-frames (a frame) or cpee-worklist (a form) would
// show it, with cpee.data, cpee.callback, cpee_callback and the cpee:message
// event. Nothing is sent: what the page would send to the callback is handed
// to a function instead.

var PagePreview = {};

// cpee.callback of the preview
PagePreview.CALLBACK = 'https://cpee.org/callback/preview';

// the worklist container, relative to the page that includes preview.js
PagePreview.CONTAINER = 'lib/worklist/container.html';

// frames or worklist: worklist tags win, then a full document or frames.js
// means a frame, everything else (an html fragment) is a worklist form
PagePreview.detect = (html) => { // {{{
  if (/<\/?worklist-(form-load|include|relative-include)\b|form\s*=\s*["']?worklist-form\b/i.test(html)) { return 'worklist'; }
  if (/<!doctype\b|<html\b|frames\.js/i.test(html)) { return 'frames'; }
  return 'worklist';
}; // }}}

// a copy of a plain object in the realm of the window win, so that instanceof
// Object/Array work inside the page
PagePreview.copy = (win,data) => win.JSON.parse(JSON.stringify(data === undefined ? {} : data));

// newer renders make older ones stop (includes are loaded asynchronously)
PagePreview.generation = 0;

// what frames.js does, without postMessage (the page is same origin, the data
// is set directly after loading, as cpee-frames does on iframe load)
PagePreview.FRAMES_SHIM = [
  'var cpee_message = new Event("cpee:message", {"bubbles":true, "cancelable":false});',
  'var cpee = { data: null, callback: null };',
  'function cpee_callback(callback,json) { window.frameElement.cpee_sent("cpee_callback", callback, json); }'
].join('\n');

// html: the page, data: cpee.data, base: url relative links of the page are
// resolved against (or undefined), sent(how,url,body): called instead of
// sending to the callback
PagePreview.frames = (area,html,data,base,sent) => { // {{{
  PagePreview.generation += 1;
  html = html.replace(/<script\b[^>]*\bsrc\s*=\s*["'][^"']*frames\.js[^"']*["'][^>]*>\s*<\/script>/gi, '');
  const shim = (base ? '<base href="' + base.replace(/"/g, '&quot;') + '"/>' : '') + '<script>' + PagePreview.FRAMES_SHIM + '</' + 'script>';
  if (/<head\b[^>]*>/i.test(html)) {
    html = html.replace(/<head\b[^>]*>/i, (m) => m + shim);
  } else if (/<html\b[^>]*>/i.test(html)) {
    html = html.replace(/<html\b[^>]*>/i, (m) => m + '<head>' + shim + '</head>');
  } else {
    html = shim + html;
  }

  const iframe = $('<iframe title="preview"></iframe>')[0];
  iframe.cpee_sent = sent;
  iframe.onload = () => {
    const win = iframe.contentWindow;
    if (!win.cpee) { return; }
    win.cpee.data = PagePreview.copy(win, data);
    win.cpee.callback = PagePreview.CALLBACK;
    win.document.dispatchEvent(win.cpee_message);
  };
  iframe.srcdoc = html;
  $(area).empty().append(iframe);
}; // }}}

// the includes of a worklist form: [[match, url], ...], relative ones against
// base (the directory of the form, as in cpee-worklist), all as absolute url.
// An invalid url (e.g. half typed) stays as it is
PagePreview.INCLUDE = /<\/?worklist-(relative-)?include\s+href=(("([^"]*)")|('([^']*)'))\s*\/?\s*>/ms;
PagePreview.absolute = (url) => { // undefined if invalid
  try { return new URL(url, location.href).href; } catch (e) { return undefined; }
};
PagePreview.include_url = (m,base) => {
  let inc = m[4] ?? m[6];
  if (m[1]) { inc = (base || location.href).match(/.*\//)[0] + inc; }
  return PagePreview.absolute(inc) ?? inc;
};
PagePreview.includes = (html,base) => Array.from(html.matchAll(new RegExp(PagePreview.INCLUDE, 'gms'))).map((m) => [m[0], PagePreview.include_url(m, base)]);

// the same as do_work/show_form in cpee-worklist (ui/js/structured.js):
// <worklist-form-load> is evaluated in the container, includes are loaded
// (relative ones against base), worklist-item becomes body. include(url)
// (optional) returns a promise of the text of an include, by default it is
// loaded
PagePreview.worklist = async (area,html,data,base,sent,user,include) => { // {{{
  include = include || ((url) => $.ajax({ type: 'GET', url: url, dataType: 'text' }));
  const gen = ++PagePreview.generation;
  const form_error = (url) => $('<div></div>').append($('<p class="worklist-include-error">Could not load <a target="_blank"></a>.</p>').find('a').attr('href', url).text(url).end()).html();

  let iform = html;
  let evaltext = '';
  let end = false;
  let count = 0;
  while (!end) {
    const matches = iform.match(/<worklist-form-load>(.*?)<\/worklist-form-load>/ms);
    if (matches && matches.length > 0) {
      evaltext += matches[1];
      iform = iform.replace(matches[0], '');
      continue;
    }
    const includes = iform.match(PagePreview.INCLUDE);
    if (includes && includes.length > 0) {
      const inc = PagePreview.include_url(includes, base);
      try {
        if (++count > 100 || !PagePreview.absolute(inc)) { throw inc; } // files that include each other never end
        const inctext = await include(inc);
        iform = iform.replace(includes[0], inctext);
      } catch (e) {
        iform = iform.replace(includes[0], form_error(inc));
      }
      if (gen != PagePreview.generation) { return; }
    } else {
      end = true;
    }
  }
  iform = iform.replaceAll('worklist-item', 'body');
  evaltext = evaltext.replaceAll('worklist-item', 'body');

  const iframe = $('<iframe title="preview"></iframe>').attr('src', PagePreview.CONTAINER)[0];
  iframe.onload = () => {
    const win = iframe.contentWindow;
    const body = $(iframe.contentDocument.body);
    body.append($("<form id='worklist-form'></form>"));
    body.append(iform);

    // same api as cpee-frames
    win.cpee = { data: PagePreview.copy(win, data), callback: PagePreview.CALLBACK };
    win.cpee_callback = (callback,json) => {
      if (typeof json == 'string') {
        try { json = JSON.parse(json); } catch (e) { }
      }
      sent('cpee_callback', callback, { user: user, raw: [], data: json });
    };
    // legacy aliases
    win.data = win.cpee.data;
    win.form = body;

    try {
      win.eval(evaltext);
    } catch (e) {
      sent('error in worklist-form-load', '', e.message);
    }
    iframe.contentDocument.dispatchEvent(new win.Event('cpee:message', {"bubbles":true, "cancelable":false}));

    $('#worklist-form', body).on('submit', function(e) {
      e.preventDefault();
      let scount = 0;
      $('select[required][form="worklist-form"]', body).each((_,s) => {
        if ($(s).val() == null) { scount += 1; }
        if (scount == 1) { $(s).focus(); }
      });
      if (scount > 0) { return false; }
      const raw = $(this).serializeArray();
      const send_data = { user: user, raw: raw, data: {} };
      raw.forEach((n) => { send_data.data[n.name] = n.value; });
      sent('form submit', PagePreview.CALLBACK, send_data);
    });
  };
  $(area).empty().append(iframe);
}; // }}}
