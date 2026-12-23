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

// The page (index.html): html and data edited with relaxngui on the left, the
// preview on the right. Every file included by a worklist form
// (<worklist-include>, <worklist-relative-include>, also inside includes) gets
// a tab of its own; the preview uses the edited includes. Parameters: page
// (url of the html, saving sends a PUT to it), data (json object, the initial
// cpee.data), kind (auto, frames or worklist), user (the user a worklist form
// is sent as). All texts are in index.html.

$(document).ready(function() {
  const params = $.query_params();
  const base = params.page ? new URL(params.page, location.href).href : undefined;
  const user = params.user || 'preview';
  const tabbar = $('#main > ui-tabbar');
  const editor = $('#main ui-area.editor');
  const preview = $('#main ui-area.preview');
  const files = []; // the page first, then the includes: { id, url, name, main, missing, div, gui }
  const datadiv = $('<div class="data"></div>'); // cpee.data, below the html of every file
  let datagui;
  let htmlrng; // the text of html.rng, every file gets a form of its own
  let count = 0;
  let shown; // what the current preview shows, as json

  const dialogue = (name,target,values) => { // {{{
    const dlg = $('ui-dialogue.' + name);
    Object.entries(values || {}).forEach(([k,v]) => { dlg.find('.' + k).text(v); });
    let tar = $(target).filter(':visible').first();
    if (tar.length == 0) { tar = $('#dialogue_anchor'); }
    uidash_dialogue(dlg, tar);
  }; // }}}

  const name_of = (url) => (url ? (url.split(/[?#]/)[0].split('/').pop() || 'page.html') : 'page.html');
  const file_of = (ele) => files.find((f) => f.id == $(ele).closest('.file').attr('data-file'));

  // the html of a file (html.rng), and the data (data.rng) {{{
  const child = (gui,name) => Array.from(gui.save().documentElement.children).find((e) => e.localName == name);
  const read = (f) => {
    const h = child(f.gui, 'html');
    return { html: h ? h.textContent : '' };
  };
  const read_data = () => {
    const data = {};
    const d = child(datagui, 'data');
    if (d) { Array.from(d.children).forEach((e) => { data[e.localName] = e.textContent; }); }
    return data;
  };
  const fill = (gui,name,fn) => {
    const doc = document.implementation.createDocument(null, 'page', null);
    const e = doc.createElement(name);
    fn(doc, e);
    doc.documentElement.appendChild(e);
    gui.content(doc);
  };
  const fill_html = (f,html) => {
    fill(f.gui, 'html', (doc,h) => { h.textContent = html; });
    f.gui.set_checkpoint(); // relaxngui does not do that for an empty html
  };
  const fill_data = (data) => fill(datagui, 'data', (doc,d) => {
    Object.entries(data || {}).forEach(([k,v]) => {
      const e = doc.createElement(k);
      e.textContent = v;
      d.appendChild(e);
    });
  });
  // }}}

  // files and their tabs: the editor shows the file of the active tab, the
  // data moves below its html {{{
  const show = (id) => {
    editor.children('.file').each((_,d) => { $(d).toggleClass('active', $(d).attr('data-file') == id); });
    editor.children('.file.active').children('.buttons').before(datadiv);
  };
  document.addEventListener('uidash:activate_tab', (e) => {
    if (e.detail.tabbed.is('#main')) { show(e.detail.active); }
  });
  const add = (url,html,main,missing) => {
    const f = { id: main ? 'page' : 'f' + (++count), url: url, name: name_of(url), main: main, missing: missing };
    f.div = $(document.importNode($('template#file')[0].content, true)).children().attr('data-file', f.id);
    editor.append(f.div);
    f.gui = new RelaxNGui(uidash_parse_xml(htmlrng),f.div.find('.form'));
    fill_html(f, html);
    if (!url) { local(f); }
    if (main) {
      tabbar.children('ui-tab[data-tab=page]').text(f.name).attr('title', url || '');
    } else {
      tabbar.children('ui-behind').before($('<ui-tab class="inactive"></ui-tab>').attr({ 'data-tab': f.id, title: url }).text(f.name));
    }
    uidash_fit_tabbar(tabbar);
    files.push(f);
    watch(f);
    return f;
  };
  const remove = (f) => {
    if (f.es) { f.es.close(); }
    const tab = tabbar.children('ui-tab[data-tab=' + f.id + ']');
    if (!tab.hasClass('inactive')) { uidash_activate_tab(tabbar.children('ui-tab[data-tab=page]')); }
    tab.remove();
    f.div.remove();
    files.splice(files.indexOf(f), 1);
    uidash_fit_tabbar(tabbar);
  };

  // the includes of the page and of the includes get tabs, new ones are
  // loaded; includes that are no longer used lose their tab, unless they
  // were changed
  const loading = new Set();
  const sync = async () => {
    const used = new Set();
    const todo = [read(files[0]).html];
    while (todo.length > 0) {
      PagePreview.includes(todo.shift(), base).forEach(([_,url]) => {
        if (used.has(url) || !PagePreview.absolute(url)) { return; } // no tab for an invalid url, e.g. half typed
        used.add(url);
        const f = files.find((g) => g.url == url);
        if (f) { todo.push(read(f).html); }
      });
    }
    files.filter((f) => !f.main && !used.has(f.url) && !f.gui.has_changed()).forEach(remove);
    const load = Array.from(used).filter((url) => !files.find((f) => f.url == url) && !loading.has(url));
    if (load.length == 0) { return; }
    await Promise.all(load.map(async (url) => {
      loading.add(url);
      let html = '', missing = false;
      try { html = await $.ajax({ url: url, dataType: 'text' }); } catch (e) { missing = true; }
      loading.delete(url);
      add(url, html, false, missing);
    }));
    await sync(); // includes of the new ones
  };
  // }}}

  // what the page sends to its callback goes to the console
  const sent = (how,url,body) => { console.log('preview ' + how + ' → ' + url, body); };

  // the preview, again only if a file or the data changed (or forced) {{{
  const render = (force) => {
    const html = read(files[0]).html;
    const data = read_data();
    const now = JSON.stringify([html, data, files.slice(1).map((f) => [f.url, read(f).html])]);
    if (!force && now == shown) { return; }
    shown = now;
    const kind = params.kind == 'frames' || params.kind == 'worklist' ? params.kind : PagePreview.detect(html);
    if (html.trim() == '') {
      preview.empty();
      return;
    }
    if (kind == 'frames') {
      PagePreview.frames(preview, html, data, base, sent);
    } else {
      // an include is taken from its tab, a missing one that is still empty fails as in the worklist
      PagePreview.worklist(preview, html, data, base, sent, user, (url) => {
        const f = files.find((g) => g.url == url);
        if (!f) { return $.ajax({ url: url, dataType: 'text' }); }
        const text = read(f).html;
        return (f.missing && text == '') ? Promise.reject(url) : Promise.resolve(text);
      });
    }
  };
  let timer;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(() => sync().then(() => render(false)), 600);
  };
  // relaxngui handles paste, drop and undo itself, they cause no input event
  editor.on('relaxngui_change input paste drop keyup', '.form, .data', later);
  // }}}

  // save puts the html back to the url of the file. If there is none, or the
  // location does not support that, Download replaces Save (like cpee-orgviz).
  // Both are greyed out while the file has no changes since it was loaded,
  // saved or downloaded {{{
  const local = (f) => {
    f.div.find('button[name=save]').prop('hidden', true);
    f.div.find('button[name=download]').prop('hidden', false);
  };
  const changed = (f) => {
    f.div.find('button[name=save], button[name=download]').prop('disabled', !f.gui.has_changed());
  };
  editor.on('relaxngui_change input paste drop keyup', '.file > .form',function() { changed(file_of(this)); });
  editor.on('click', 'button[name=download]', function() {
    const f = file_of(this);
    const blob = new Blob([read(f).html], { type: 'text/html' });
    const a = $('<a></a>').attr({ href: URL.createObjectURL(blob), download: f.name });
    a[0].click();
    URL.revokeObjectURL(a.attr('href'));
    f.gui.set_checkpoint();
    changed(f);
  });
  editor.on('click', 'button[name=save]', function() {
    const button = this;
    const f = file_of(this);
    f.saved = read(f).html; // the change notification of this save is no external change
    $.ajax({ url: f.url, type: 'PUT', contentType: 'text/html', data: f.saved }).then(() => {
      f.gui.set_checkpoint();
      if (f.missing && !f.es) { watch(f); } // no change notifications for a file that did not exist
      f.missing = false;
      changed(f);
    }, (xhr) => {
      f.saved = undefined;
      if ([0, 403, 404, 405, 501].includes(xhr.status)) { // no PUT at this location
        local(f);
        dialogue('no-save', f.div.find('button[name=download]'));
      } else {
        dialogue('save-failed', button, { reason: xhr.status + ' ' + xhr.statusText });
      }
    });
  }); // }}}

  // changes from elsewhere: if the location of a file sends change
  // notifications (server-sent events, e.g. cpee-dstore), it is loaded again
  // when it changes. Without local changes the editor gets the new version,
  // with local changes the user is asked. Locations without server-sent
  // events close the connection at once, nothing happens. {{{
  const watch = (f) => {
    if (!f.url || !window.EventSource) { return; }
    try { f.es = new EventSource(f.url); } catch (e) { return; }
    f.es.onmessage = (e) => {
      let ev;
      try { ev = JSON.parse(e.data); } catch (x) { return; }
      if (ev.op == 'update' || ev.op == 'append') { reload(f); }
      if (ev.op == 'delete') {
        f.missing = true;
        if (f.main) { gone(f); }
      }
    };
    f.es.onerror = () => {
      if (f.es && f.es.readyState == EventSource.CLOSED) { f.es = undefined; }
    };
  };
  // the page was deleted elsewhere: everything is blanked, and the browser tab
  // closes. Browsers only allow that for tabs opened by a script (or without
  // history), otherwise a bubble on the blank page says so
  const gone = (f) => {
    clearTimeout(timer);
    files.forEach((g) => { if (g.es) { g.es.close(); } });
    $('ui-dialogue.open').each((_,d) => { uidash_dialogue_close(d); });
    $('#main').remove();
    window.close();
    setTimeout(() => { if (!window.closed) { dialogue('deleted', null, { name: f.name }); } }, 100);
  };
  const replace = (f,text) => {
    fill_html(f, text);
    f.missing = false;
    changed(f);
    later();
  };
  const reload = async (f) => {
    let text;
    try {
      const res = await fetch(f.url, { cache: 'no-store' });
      if (!res.ok) { return; }
      text = await res.text();
    } catch (e) { return; }
    if (!files.includes(f)) { return; }
    if (f.saved !== undefined && text == f.saved) { // our own save
      f.saved = undefined;
      return;
    }
    if (text == read(f).html) { // same as in the editor
      f.gui.set_checkpoint();
      changed(f);
      return;
    }
    if (f.gui.has_changed()) {
      $('ui-dialogue.external-change').data('file', f).data('text', text);
      dialogue('external-change', tabbar.children('ui-tab[data-tab=' + f.id + ']'), { name: f.name });
      return;
    }
    replace(f, text);
  };
  $('ui-dialogue.external-change').on('click', 'button', function() {
    const dlg = $('ui-dialogue.external-change');
    uidash_dialogue_close(dlg);
    const f = dlg.data('file');
    if (f && files.includes(f)) { replace(f, dlg.data('text')); }
  }); // }}}

  Promise.all([
    $.ajax({ url: 'lib/html.rng', dataType: 'text' }),
    $.ajax({ url: 'lib/data.rng', dataType: 'text' }),
    base ? $.ajax({ url: base, dataType: 'text' }) : Promise.resolve(''),
    document.fonts.load('1em uidash-icons')
  ]).then(([hrng,drng,html]) => {
    htmlrng = hrng;
    let data = {};
    try { data = params.data ? JSON.parse(params.data) : {}; } catch (e) { console.log('data is no json object: ' + e.message); }
    add(base, html, true, false);
    datagui = new RelaxNGui(uidash_parse_xml(drng), datadiv);
    fill_data(data);
    show('page');
    sync().then(() => render(true));
  }, (xhr) => {
    dialogue('load-failed', null, { page: params.page, reason: xhr.status + ' ' + xhr.statusText });
  });
});
