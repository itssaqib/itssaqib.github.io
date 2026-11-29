/* =========================================================
   Website editor — edits data/content.json, regenerates the
   page HTML with admin/render.js and commits everything to
   GitHub in one commit (GitHub Pages then redeploys the site).
   ========================================================= */
(function () {
  'use strict';

  const R = window.SiteRender;
  const PB = window.PageBuilder;
  const params = new URLSearchParams(location.search);

  /* ---------- settings ---------- */
  const CFG = {
    owner: params.get('owner') || 'itssaqib',
    repo: params.get('repo') || 'itssaqib.github.io',
    branch: params.get('branch') || 'main',
    api: (params.get('api') || 'https://api.github.com').replace(/\/$/, ''), // ?api= is only for local testing
  };
  const TOKEN_KEY = 'siteEditorToken:' + CFG.owner + '/' + CFG.repo;

  /* ---------- state ---------- */
  const state = {
    token: '',
    content: null,          // working copy
    savedText: '',          // data/content.json as loaded (to detect changes)
    uploads: new Map(),     // path -> { base64, name, size }
    previews: new Map(),    // path -> object URL (for files not yet published)
    tab: 'home',
    pageView: null,         // id of the custom page open in the page builder
    editing: null,          // { list, index, draft, uploads: [] }
    busy: 0,                // files still being prepared
    lastCommit: null,
  };

  // Run fn while marking the editor busy (Save / Publish wait for it)
  async function busy(fn) {
    state.busy++;
    try { return await fn(); } finally { state.busy--; }
  }
  function notBusy() {
    if (state.busy) { toast('Please wait a moment — the file is still being prepared.', true); return false; }
    return true;
  }
  function notEditing() {
    if (state.editing) { toast('Save or cancel the open form first.', true); return false; }
    return true;
  }

  /* ---------- small DOM helpers ---------- */
  const $ = (sel) => document.querySelector(sel);

  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      Object.entries(props).forEach(([k, v]) => {
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'value') el.value = v;
        else if (k === 'checked') el.checked = !!v;
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    children.flat().forEach((c) => {
      if (c == null || c === false) return;
      el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return el;
  }

  function toast(msg, isError) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.toggle('error', !!isError);
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), isError ? 6000 : 3000);
  }

  function dialog(title, body, okLabel, showCancel = true) {
    return new Promise((resolve) => {
      const d = $('#dialog');
      $('#dialogTitle').textContent = title;
      const b = $('#dialogBody');
      b.innerHTML = '';
      if (typeof body === 'string') b.appendChild(h('p', null, body));
      else b.appendChild(body);
      $('#dialogOk').textContent = okLabel || 'OK';
      $('#dialogOk').hidden = okLabel === null;
      $('#dialogCancel').hidden = !showCancel;
      // Answer as soon as a button is pressed (the browser's "close" event can come late)
      let done = false;
      const finish = (v) => { if (done) return; done = true; resolve(v || 'cancel'); };
      d.querySelector('form').onsubmit = (e) => {
        e.preventDefault();
        const v = (e.submitter && e.submitter.value) || 'ok';
        finish(v);
        d.close(v);
      };
      d.oncancel = () => finish('cancel');
      d.onclose = () => finish(d.returnValue);
      d.returnValue = 'cancel';
      d.showModal();
    }).then((v) => (v === 'ok' ? true : v === 'cancel' ? false : v));
  }

  const clone = (o) => JSON.parse(JSON.stringify(o));

  function slug(s) {
    return String(s || 'file').toLowerCase()
      .replace(/\.[a-z0-9]+$/, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || 'file';
  }
  const stamp = () => Date.now().toString(36);

  /* ---------- GitHub API ---------- */
  async function gh(method, path, body, raw) {
    const res = await fetch(CFG.api + path, {
      method,
      cache: 'no-store',
      headers: {
        Authorization: 'Bearer ' + state.token,
        Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      let msg = res.status + ' ' + res.statusText;
      try { const j = await res.json(); if (j.message) msg = j.message + ' (' + res.status + ')'; } catch (e) { /* ignore */ }
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return raw ? res.text() : res.json();
  }

  const repoPath = (p) => '/repos/' + CFG.owner + '/' + CFG.repo + p;

  function getFile(path, ref) {
    return gh('GET', repoPath('/contents/' + path.split('/').map(encodeURIComponent).join('/') + '?ref=' + encodeURIComponent(ref)), null, true);
  }
  async function getFileOrNull(path, ref) {
    try { return (await getFile(path, ref)).replace(/\r\n/g, '\n'); } catch (e) { if (e.status === 404) return null; throw e; }
  }

  async function headSha() {
    const ref = await gh('GET', repoPath('/git/ref/heads/' + CFG.branch));
    return ref.object.sha;
  }

  /* ---------- login ---------- */
  function readToken() {
    try { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }
  function storeToken(t, remember) {
    try {
      localStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(TOKEN_KEY);
      if (t) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t);
    } catch (e) { /* storage blocked */ }
  }

  function showLogin(errorMsg) {
    $('#loading').hidden = true;
    $('#app').hidden = true;
    $('#login').hidden = false;
    $('#logoutBtn').hidden = true;
    $('#repoName').textContent = CFG.owner + '/' + CFG.repo;
    const e = $('#loginError');
    e.hidden = !errorMsg;
    e.textContent = errorMsg || '';
  }

  async function signIn(token, remember) {
    state.token = token.trim();
    $('#loginBtn').disabled = true;
    try {
      const repo = await gh('GET', repoPath(''));
      if (!repo.permissions || !repo.permissions.push) {
        throw new Error('This token can read the repository but cannot save. Give it “Contents: Read and write”.');
      }
      storeToken(state.token, remember);
      await loadContent();
    } catch (err) {
      state.token = '';
      storeToken('', false);
      const msg = err.status === 401 ? 'Token not accepted. Check that you copied the whole token and it has not expired.'
        : err.status === 404 ? 'Repository not found for this token. Make sure the token has access to ' + CFG.owner + '/' + CFG.repo + '.'
          : err.message;
      showLogin(msg);
    } finally {
      $('#loginBtn').disabled = false;
    }
  }

  async function loadContent() {
    $('#login').hidden = true;
    $('#app').hidden = true;
    $('#loading').hidden = false;
    $('#loading').textContent = 'Loading your website data…';
    const sha = await headSha();
    const text = (await getFile('data/content.json', sha)).replace(/\r\n/g, '\n');
    state.savedText = text;
    state.content = R.migrate(JSON.parse(text));
    // an older data file gets upgraded; that counts as a change only after a real edit
    if (contentText() !== text && JSON.parse(text).version !== 2) state.savedText = contentText();
    state.uploads.clear();
    state.editing = null;
    state.pageView = null;
    $('#loading').hidden = true;
    $('#app').hidden = false;
    $('#logoutBtn').hidden = false;
    renderTabs();
    render();
  }

  /* ---------- change tracking ---------- */
  function contentText() {
    return JSON.stringify(state.content, null, 2) + '\n';
  }
  function isDirty() {
    return contentText() !== state.savedText || state.uploads.size > 0;
  }
  function updateStatus() {
    const dirty = isDirty();
    const s = $('#changeStatus');
    s.textContent = dirty ? 'You have changes that are not on the website yet' : 'No changes — the website is up to date';
    s.classList.toggle('dirty', dirty);
    $('#publishBtn').disabled = !dirty || !!state.editing;
    $('#discardBtn').disabled = !dirty;
    $('#publishBtn').title = state.editing ? 'Save or cancel the open form first' : '';
  }

  window.addEventListener('beforeunload', (e) => {
    if (state.content && (isDirty() || state.editing)) { e.preventDefault(); e.returnValue = ''; }
  });

  /* ---------- files (uploads) ---------- */
  function fileToBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1]);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }

  // Resize large photos so the website stays fast (longest side max 1600px)
  async function resizeImage(file, maxSide) {
    if (file.type === 'image/svg+xml' || file.type === 'image/gif') return { blob: file, ext: file.name.split('.').pop() };
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((res, rej) => {
        const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not read this image. Use JPG or PNG.')); i.src = url;
      });
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.86));
      return { blob, ext: 'jpg' };
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  async function stageUpload(path, blob, name) {
    if (blob.size > 50 * 1024 * 1024) throw new Error('This file is larger than 50 MB. Please use a smaller file.');
    const base64 = await fileToBase64(blob);
    state.uploads.set(path, { base64, name, size: blob.size });
    state.previews.set(path, URL.createObjectURL(blob));
    if (state.editing) state.editing.uploads.push(path);
    updateStatus();
    return path;
  }

  function pickFile(accept) {
    return new Promise((resolve) => {
      const inp = h('input', { type: 'file', accept });
      inp.addEventListener('change', () => resolve(inp.files[0] || null));
      inp.click();
    });
  }

  async function uploadPdf(baseName, folder) {
    const file = await pickFile('application/pdf,.pdf');
    if (!file) return null;
    if (!/\.pdf$/i.test(file.name)) { toast('Please choose a PDF file.', true); return null; }
    return busy(async () => {
      try {
        const path = folder + '/' + slug(baseName || file.name) + '-' + stamp() + '.pdf';
        await stageUpload(path, file, file.name);
        toast('PDF attached — it will be uploaded when you publish.');
        return path;
      } catch (err) {
        toast(err.message, true);
        return null;
      }
    });
  }

  async function uploadImage(baseName, folder) {
    const file = await pickFile('image/*');
    if (!file) return null;
    return busy(async () => {
      try {
        const { blob, ext } = await resizeImage(file, 1600);
        const path = folder + '/' + slug(baseName || file.name) + '-' + stamp() + '.' + ext;
        await stageUpload(path, blob, file.name);
        return path;
      } catch (err) {
        toast(err.message, true);
        return null;
      }
    });
  }

  // Show "Preparing…" on a button while an upload runs
  async function withButton(btn, fn) {
    const old = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Preparing…';
    try { return await fn(); } finally { btn.disabled = false; btn.textContent = old; }
  }

  const imgSrc = (path) => state.previews.get(path) || path;

  /* =========================================================
     Form fields
     ========================================================= */

  // One form field bound to draft[f.key]
  function field(draft, f) {
    if (f.type === 'repeater') return repeater(draft, f);
    if (f.type === 'image') return imageField(draft, f);
    if (f.type === 'checkbox') {
      const box = h('input', { type: 'checkbox', checked: !!draft[f.key] });
      box.addEventListener('change', () => { draft[f.key] = box.checked; });
      return h('label', { class: 'check' }, box, h('span', { text: f.label }));
    }
    const wrap = h('label', { class: 'field' }, h('span', { text: f.label + (f.required ? ' *' : '') }));
    let input;
    const val = draft[f.key] == null ? '' : draft[f.key];
    if (f.type === 'textarea') {
      input = h('textarea', { class: f.tall ? 'tall' : null, placeholder: f.placeholder || null });
      input.value = val;
    } else if (f.type === 'select') {
      const opts = typeof f.options === 'function' ? f.options() : f.options;
      input = h('select', null, opts.map((o) => h('option', { value: o.value, text: o.label })));
      input.value = val;
      if (input.value !== String(val) && opts.length) { input.value = opts[0].value; draft[f.key] = opts[0].value; }
    } else {
      input = h('input', { type: 'text', placeholder: f.placeholder || null, value: val, spellcheck: f.type === 'url' ? 'false' : null });
    }
    const set = () => { draft[f.key] = f.clean ? f.clean(input.value) : input.value; wrap.classList.remove('invalid'); };
    input.addEventListener('input', set);
    input.addEventListener('change', () => { set(); if (f.clean) input.value = draft[f.key]; if (f.onChange) f.onChange(draft); });
    wrap.appendChild(input);
    if (f.hint) wrap.appendChild(h('span', { class: 'hint', text: typeof f.hint === 'function' ? f.hint(draft) : f.hint }));
    if (f.upload) {
      const line = h('div', { class: 'upload-line' });
      const btn = h('button', { type: 'button', class: 'btn small', text: f.upload.label || 'Upload PDF…' });
      btn.addEventListener('click', async () => {
        const name = f.upload.name ? f.upload.name(draft) : (draft.title || draft.label || '');
        const p = await withButton(btn, () => uploadPdf(name, f.upload.folder));
        if (p) { draft[f.key] = p; input.value = p; input.dispatchEvent(new Event('input', { bubbles: true })); }
      });
      line.append(btn, f.upload.note || 'or paste a link above');
      wrap.appendChild(line);
    }
    wrap._validate = () => {
      if (f.required && !String(draft[f.key] || '').trim()) { wrap.classList.add('invalid'); return false; }
      return true;
    };
    return wrap;
  }

  function imageField(draft, f) {
    const img = h('img', { class: 'preview-img', src: draft[f.key] ? imgSrc(draft[f.key]) : '', alt: '' });
    img.hidden = !draft[f.key];
    const wrap = h('div', { class: 'field' }, h('span', { text: f.label + (f.required ? ' *' : '') }), img);
    const btn = h('button', { type: 'button', class: 'btn small', text: draft[f.key] ? 'Replace…' : 'Choose image…' });
    const rm = h('button', { type: 'button', class: 'link-btn', text: 'Remove' });
    rm.hidden = !draft[f.key] || f.required;
    btn.addEventListener('click', async () => {
      const p = await withButton(btn, () => uploadImage(draft.title || draft.name || draft.caption || f.name || 'image', f.folder || 'images/uploads'));
      if (p) {
        draft[f.key] = p; img.src = imgSrc(p); img.hidden = false; btn.textContent = 'Replace…'; rm.hidden = !!f.required;
        wrap.classList.remove('invalid'); wrap.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    rm.addEventListener('click', () => { draft[f.key] = ''; img.hidden = true; rm.hidden = true; btn.textContent = 'Choose image…'; wrap.dispatchEvent(new Event('input', { bubbles: true })); });
    wrap.appendChild(h('div', { class: 'upload-line' }, btn, rm, f.hint || 'JPG or PNG. Large images are resized automatically.'));
    wrap._validate = () => { if (f.required && !draft[f.key]) { wrap.classList.add('invalid'); return false; } return true; };
    return wrap;
  }

  // A list of small sub-forms (gallery photos, buttons, entries …)
  function repeater(draft, f) {
    if (!Array.isArray(draft[f.key])) draft[f.key] = [];
    const list = draft[f.key];
    const box = h('div', { class: 'repeater' }, h('span', { class: 'repeater-label', text: f.label }));
    const rows = h('div', { class: 'repeater-rows' });
    box.appendChild(rows);
    const changed = () => box.dispatchEvent(new Event('input', { bubbles: true }));
    function draw() {
      rows.innerHTML = '';
      list.forEach((row, i) => {
        const tools = h('div', { class: 'rep-tools' },
          h('span', { class: 'rep-num', text: '#' + (i + 1) + (row.hidden ? ' · hidden' : '') }),
          h('button', { type: 'button', class: 'icon-btn', title: 'Move up', text: '↑', disabled: i === 0, onclick: () => { [list[i - 1], list[i]] = [list[i], list[i - 1]]; draw(); changed(); } }),
          h('button', { type: 'button', class: 'icon-btn', title: 'Move down', text: '↓', disabled: i === list.length - 1, onclick: () => { [list[i + 1], list[i]] = [list[i], list[i + 1]]; draw(); changed(); } }),
          h('button', { type: 'button', class: 'btn small', text: row.hidden ? 'Show' : 'Hide', onclick: () => { row.hidden = !row.hidden; draw(); changed(); } }),
          h('button', { type: 'button', class: 'icon-btn', title: 'Remove', text: '✕', onclick: () => { list.splice(i, 1); draw(); changed(); } }));
        rows.appendChild(h('div', { class: 'rep-row' + (row.hidden ? ' is-hidden' : '') }, tools, h('div', { class: 'rep-fields' }, formFields(row, f.fields))));
      });
      if (!list.length) rows.appendChild(h('div', { class: 'empty', text: 'None yet.' }));
    }
    draw();
    box.appendChild(h('button', {
      type: 'button', class: 'btn small', text: '+ ' + (f.addLabel || 'Add'),
      onclick: () => { list.push(f.newRow ? f.newRow() : {}); draw(); changed(); },
    }));
    box._validate = () => true;
    return box;
  }

  // Small {a, b} rows with hide & remove (paper buttons, ImpactAI buttons/numbers, research links)
  function pairList(draft, cfg) {
    draft[cfg.key] = draft[cfg.key] || [];
    const box = h('div', { class: 'links-edit' }, h('span', { text: cfg.label }));
    const rows = h('div');
    box.appendChild(rows);
    const changed = () => box.dispatchEvent(new Event('input', { bubbles: true }));
    function draw() {
      rows.innerHTML = '';
      draft[cfg.key].forEach((row, i) => {
        const a = h('input', { type: 'text', value: row[cfg.a], placeholder: cfg.aPlaceholder });
        const b = h('input', { type: 'text', value: row[cfg.b], placeholder: cfg.bPlaceholder, spellcheck: 'false' });
        a.addEventListener('input', () => { row[cfg.a] = a.value; });
        b.addEventListener('input', () => { row[cfg.b] = b.value; });
        const up = cfg.upload ? h('button', {
          type: 'button', class: 'btn small', text: 'Upload PDF…',
          onclick: async (e) => {
            const p = await withButton(e.currentTarget, () => uploadPdf((draft.title || '') + ' ' + (row[cfg.a] || ''), cfg.upload.folder));
            if (p) { row[cfg.b] = p; b.value = p; changed(); }
          },
        }) : h('span');
        const hide = h('button', { type: 'button', class: 'btn small', text: row.hidden ? 'Show' : 'Hide', title: 'Hide without deleting',
          onclick: () => { row.hidden = !row.hidden; draw(); changed(); } });
        const del = h('button', { type: 'button', class: 'icon-btn', title: 'Remove', text: '✕', onclick: () => { draft[cfg.key].splice(i, 1); draw(); changed(); } });
        rows.appendChild(h('div', { class: 'link-row' + (row.hidden ? ' is-hidden' : '') }, a, b, up, hide, del));
      });
      if (!draft[cfg.key].length) rows.appendChild(h('div', { class: 'empty', text: cfg.emptyText || 'None.' }));
    }
    draw();
    box.appendChild(h('button', {
      type: 'button', class: 'btn small', text: '+ ' + (cfg.addLabel || 'Add'),
      onclick: () => { draft[cfg.key].push({ [cfg.a]: cfg.aDefault || '', [cfg.b]: '' }); draw(); changed(); },
    }));
    return box;
  }

  // Build fields for an object. Items are field defs, {row: [...]} or functions(draft) -> element
  function formFields(draft, fields) {
    const list = typeof fields === 'function' ? fields(draft) : fields;
    return list.map((f) => {
      if (typeof f === 'function') return f(draft);
      if (f.row) return h('div', { class: f.row.length === 3 ? 'row-3' : (f.row.length === 1 ? 'row-1' : 'row') }, f.row.map((x) => field(draft, x)));
      return field(draft, f);
    });
  }

  function validate(container) {
    let ok = true;
    container.querySelectorAll('.field').forEach((w) => { if (w._validate && !w._validate()) ok = false; });
    if (!ok) toast('Please fill in the required fields (marked *).', true);
    return ok;
  }

  /* =========================================================
     List editor: items with ↑ ↓ Edit Hide Delete and an Add button
     opts: { items, fields, summary(item) -> {title, sub, thumb}, newItem(), addAtTop,
             emptyText, hideable, canDelete(item), deleteMessage(item), onDelete(item),
             afterSave(item), onSaved(), extraTools(item, i) }
     ========================================================= */
  function listEditor(opts) {
    const wrap = h('div', { class: 'list-wrap' });
    const ul = h('ul', { class: 'list' });
    wrap.appendChild(ul);
    const items = opts.items;

    function openForm(index, isNew) {
      if (!notEditing()) return;
      const draft = isNew ? opts.newItem() : clone(items[index]);
      state.editing = { list: items, index, isNew, draft, uploads: [] };
      updateStatus();
      draw();
    }

    function closeForm(save) {
      const ed = state.editing;
      if (save) {
        if (ed.isNew) {
          if (opts.addAtTop) items.unshift(ed.draft); else items.push(ed.draft);
        } else {
          items[ed.index] = ed.draft;
        }
        if (opts.afterSave) opts.afterSave(ed.draft, ed);
      } else {
        ed.uploads.forEach((p) => { state.uploads.delete(p); });
      }
      state.editing = null;
      if (opts.onSaved) opts.onSaved();
      render();
      updateStatus();
      if (save) toast(ed.isNew ? 'Added. Click “Publish to website” when you are done.' : 'Saved. Click “Publish to website” when you are done.');
    }

    function formCard(draft) {
      const card = h('div', { class: 'card' }, formFields(draft, opts.fields));
      card.appendChild(h('div', { class: 'card-actions' },
        h('button', { type: 'button', class: 'btn', text: 'Cancel', onclick: () => closeForm(false) }),
        h('button', { type: 'button', class: 'btn primary', text: 'Save', onclick: () => { if (notBusy() && validate(card)) closeForm(true); } }),
      ));
      setTimeout(() => {
        const firstInput = card.querySelector('input[type=text], textarea, select');
        if (firstInput) firstInput.focus({ preventScroll: true });
        card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 30);
      return card;
    }

    function draw() {
      ul.innerHTML = '';
      const ed = state.editing && state.editing.list === items ? state.editing : null;
      if (ed && ed.isNew && opts.addAtTop) ul.appendChild(h('li', { class: 'item editing' }, formCard(ed.draft)));
      items.forEach((it, i) => {
        if (ed && !ed.isNew && ed.index === i) {
          ul.appendChild(h('li', { class: 'item editing' }, formCard(ed.draft)));
          return;
        }
        const s = opts.summary(it);
        const canDel = opts.canDelete ? opts.canDelete(it) : true;
        ul.appendChild(h('li', { class: 'item' + (it.hidden ? ' is-hidden' : '') },
          s.thumb ? h('img', { class: 'thumb', src: imgSrc(s.thumb), alt: '' }) : null,
          h('div', { class: 'text' },
            h('div', { class: 'title' }, s.title || '(no title)', it.hidden ? h('span', { class: 'hidden-badge', text: 'Hidden' }) : null, s.badge ? h('span', { class: 'kind-badge', text: s.badge }) : null),
            s.sub ? h('div', { class: 'sub', text: s.sub }) : null),
          h('div', { class: 'tools' },
            opts.extraTools ? opts.extraTools(it, i) : null,
            h('button', { type: 'button', class: 'icon-btn', title: 'Move up', text: '↑', disabled: i === 0 || !!state.editing,
              onclick: () => { [items[i - 1], items[i]] = [items[i], items[i - 1]]; if (opts.onMove) opts.onMove(); draw(); updateStatus(); } }),
            h('button', { type: 'button', class: 'icon-btn', title: 'Move down', text: '↓', disabled: i === items.length - 1 || !!state.editing,
              onclick: () => { [items[i + 1], items[i]] = [items[i], items[i + 1]]; if (opts.onMove) opts.onMove(); draw(); updateStatus(); } }),
            h('button', { type: 'button', class: 'btn small', text: 'Edit', disabled: !!state.editing, onclick: () => openForm(i, false) }),
            opts.hideable ? h('button', { type: 'button', class: 'btn small', text: it.hidden ? 'Show' : 'Hide', disabled: !!state.editing,
              title: it.hidden ? 'Show it on the website again' : 'Hide from the website without deleting',
              onclick: () => { it.hidden = !it.hidden; if (opts.onHide) opts.onHide(it); render(); } }) : null,
            canDel ? h('button', { type: 'button', class: 'btn small danger', text: 'Delete', disabled: !!state.editing,
              onclick: async () => {
                const msg = opts.deleteMessage ? opts.deleteMessage(it) : '“' + (s.title || 'this item') + '” will be removed from the website when you publish.';
                const ok = await dialog('Delete this?', msg, 'Delete');
                if (!ok) return;
                const idx = items.indexOf(it);
                if (idx >= 0) items.splice(idx, 1);
                if (opts.onDelete) opts.onDelete(it);
                if (opts.onSaved) opts.onSaved();
                render(); updateStatus();
              } }) : null,
          )));
      });
      if (ed && ed.isNew && !opts.addAtTop) ul.appendChild(h('li', { class: 'item editing' }, formCard(ed.draft)));
      if (!items.length && !ed) ul.appendChild(h('li', { class: 'empty', text: opts.emptyText || 'Nothing here yet.' }));
    }

    draw();
    wrap._add = () => openForm(-1, true);
    return wrap;
  }

  function section(title, addLabel, editorEl, extra) {
    const head = h('h2', null, h('span', { text: title }));
    const right = h('span', { class: 'head-tools' });
    if (extra) right.append(...[].concat(extra));
    if (addLabel && editorEl) right.appendChild(h('button', { type: 'button', class: 'btn', text: '+ ' + addLabel, onclick: () => editorEl._add() }));
    head.appendChild(right);
    return [head, editorEl];
  }

  // Simple object form (not a list) that writes straight into the working copy
  function liveForm(obj, fields) {
    const box = h('div', { class: 'card' }, formFields(obj, fields));
    const upd = () => setTimeout(updateStatus, 0);
    box.addEventListener('input', upd);
    box.addEventListener('change', upd);
    box.addEventListener('click', () => setTimeout(updateStatus, 50));
    return box;
  }

  function uniqueId(base, taken) {
    let id = base || ('sec-' + stamp());
    let n = 2;
    while (taken.includes(id)) id = base + '-' + (n++);
    return id;
  }

  /* =========================================================
     Tabs
     ========================================================= */
  const MD_HINT = 'Formatting: *italic*, **bold**, [link text](https://…). Leave an empty line to start a new paragraph.';

  const TABS = [
    { id: 'home', label: 'Home', render: renderHome },
    { id: 'research', label: 'Research', render: renderResearch },
    { id: 'teaching', label: 'Teaching', render: renderTeaching },
    { id: 'resources', label: 'Resources', render: renderResources },
    { id: 'fieldwork', label: 'Fieldwork', render: renderFieldwork },
    { id: 'impactai', label: 'ImpactAI', render: renderImpact },
    { id: 'cv', label: 'CV', render: renderCV },
    { id: 'pages', label: 'Pages & menu', render: renderPages },
  ];

  function renderTabs() {
    const nav = $('#tabs');
    nav.innerHTML = '';
    TABS.forEach((t) => {
      nav.appendChild(h('button', {
        type: 'button', class: (t.id === state.tab ? 'active' : '') + (t.id === 'pages' ? ' tab-pages' : ''), text: t.label,
        onclick: () => {
          if (!notEditing()) return;
          state.tab = t.id; state.pageView = null; renderTabs(); render(); window.scrollTo(0, 0);
        },
      }));
    });
  }

  function render() {
    const panel = $('#panel');
    panel.innerHTML = '';
    TABS.find((t) => t.id === state.tab).render(panel);
    updateStatus();
  }

  /* ---------- Home ---------- */
  function renderHome(panel) {
    const home = state.content.home;
    panel.appendChild(h('p', { class: 'intro', text: 'The text and photo on your home page.' }));

    const aff = listEditor({
      items: home.affiliations,
      hideable: true,
      fields: [{ row: [{ key: 'name', label: 'Name', required: true }, { key: 'url', label: 'Link', type: 'url', placeholder: 'https://…' }] }],
      summary: (a) => ({ title: a.name, sub: a.url }),
      newItem: () => ({ name: '', url: '' }),
      emptyText: 'No affiliations.',
    });
    panel.append(...section('Affiliations (top line)', 'Add affiliation', aff));

    panel.append(h('h2', null, h('span', { text: 'Bio' })));
    panel.appendChild(liveForm(home, [
      { key: 'shortBio', label: 'Main bio (always visible)', type: 'textarea', tall: true, hint: MD_HINT },
    ]));
    panel.appendChild(liveForm(home.paperLink, [
      { row: [
        { key: 'label', label: 'Link after the bio — text', placeholder: 'Read Paper' },
        { key: 'url', label: 'Link after the bio — address', type: 'url', hint: 'Leave empty to hide the link.',
          upload: { folder: 'papers', name: () => 'paper', note: 'or upload a PDF' } },
      ] },
    ]));
    panel.appendChild(liveForm(home, [
      { key: 'extraBio', label: '“Read More” text (hidden until clicked)', type: 'textarea', tall: true, hint: MD_HINT + ' Leave empty to hide the Read More button.' },
    ]));

    panel.append(h('h2', null, h('span', { text: 'Photo' })));
    const img = h('img', { class: 'preview-img', src: imgSrc(home.photo), alt: 'Current photo' });
    panel.appendChild(h('div', { class: 'card' },
      img,
      h('div', { class: 'card-actions', style: 'justify-content:flex-start' },
        h('button', { type: 'button', class: 'btn', text: 'Change photo…', onclick: async (e) => {
          const p = await withButton(e.currentTarget, () => uploadImage('saqib-photo', 'photo'));
          if (p) { home.photo = p; img.src = imgSrc(p); updateStatus(); toast('Photo changed — publish to put it on the website.'); }
        } }))));
  }

  /* ---------- Research ---------- */
  function paperFields() {
    return [
      { key: 'title', label: 'Title', required: true },
      { key: 'category', label: 'Section', type: 'select', options: () => state.content.research.sections.map((s) => ({ value: s.id, label: s.title + (s.hidden ? ' (hidden)' : '') })) },
      { row: [
        { key: 'coauthors', label: 'Co-authors', placeholder: 'e.g. Chungeun Yoon & Inbok Rhee', hint: 'Shown as “(with …)”. Leave empty if none.' },
        { key: 'year', label: 'Year', placeholder: 'e.g. 2025' },
      ] },
      { row: [
        { key: 'venue', label: 'Journal / outlet', placeholder: 'e.g. Labour Economics', hint: 'e.g. “Journal of Human Capital, r&r”' },
        { key: 'venueUrl', label: 'Journal link', type: 'url', placeholder: 'https://…', hint: 'Optional.' },
      ] },
      { key: 'venueItalic', label: 'Show journal name in italics', type: 'checkbox' },
      { key: 'abstract', label: 'Abstract', type: 'textarea', tall: true, hint: 'Leave empty to hide the Abstract button.' },
      (draft) => pairList(draft, {
        key: 'links', label: 'Buttons (Paper, Ungated Paper, Slides …)', a: 'label', b: 'url',
        aPlaceholder: 'Button text', bPlaceholder: 'Link or uploaded PDF', aDefault: 'Paper',
        addLabel: 'Add button', emptyText: 'No buttons.', upload: { folder: 'papers/pdf' },
      }),
    ];
  }

  function renderResearch(panel) {
    const r = state.content.research;
    const all = r.papers;
    panel.appendChild(h('p', { class: 'intro', text: 'The Research page: intro line, links, sections and papers. “Hide” keeps something saved here but takes it off the website. Empty or hidden sections are not shown.' }));

    panel.append(h('h2', null, h('span', { text: 'Top of the page' })));
    panel.appendChild(liveForm(r, [
      { key: 'intro', label: 'Intro line' },
      (d) => pairList(d, { key: 'links', label: 'Links under it (Google Scholar / CV …)', a: 'label', b: 'url', aPlaceholder: 'Text', bPlaceholder: 'https://… or cv/saqib_cv.pdf', addLabel: 'Add link' }),
    ]));

    // Section manager
    const secEd = listEditor({
      items: r.sections,
      hideable: true,
      fields: [
        { row: [
          { key: 'title', label: 'Section heading', required: true, placeholder: 'e.g. Book Chapters' },
          { key: 'short', label: 'Name in the jump menu', placeholder: 'Optional — shorter name' },
        ] },
        { row: [{ key: 'style', label: 'Style', type: 'select', options: [{ value: 'full', label: 'Full (abstracts, buttons, lines)' }, { value: 'compact', label: 'Compact (titles only)' }] }] },
      ],
      summary: (s) => ({ title: s.title, sub: all.filter((p) => p.category === s.id).length + ' paper(s) · ' + (s.style === 'compact' ? 'compact' : 'full') }),
      newItem: () => ({ id: '', title: '', short: '', style: 'full', hidden: false }),
      afterSave: (s) => { if (!s.id) s.id = uniqueId('sec-' + (R.slugify(s.title) || stamp()), r.sections.filter((x) => x !== s).map((x) => x.id)); },
      deleteMessage: (s) => {
        const n = all.filter((p) => p.category === s.id).length;
        return 'The section “' + s.title + '”' + (n ? ' and its ' + n + ' paper(s)' : '') + ' will be deleted when you publish. (To keep the papers, move them to another section first, or use Hide.)';
      },
      onDelete: (s) => { for (let i = all.length - 1; i >= 0; i--) if (all[i].category === s.id) all.splice(i, 1); },
      onMove: () => { sortPapers(); },
      emptyText: 'No sections.',
    });
    panel.append(...section('Sections (order on the page)', 'Add section', secEd));

    r.sections.forEach((sec) => {
      const items = all.filter((p) => p.category === sec.id);
      function sync() {
        const moved = items.filter((p) => p.category !== sec.id);
        const next = [];
        r.sections.forEach((c) => {
          if (c.id === sec.id) next.push(...items.filter((p) => p.category === sec.id));
          else next.push(...moved.filter((p) => p.category === c.id), ...all.filter((p) => p.category === c.id));
        });
        all.length = 0;
        next.forEach((p) => all.push(p));
      }
      const ed = listEditor({
        items,
        fields: paperFields,
        addAtTop: true,
        hideable: true,
        summary: (p) => ({
          title: p.title,
          sub: [p.coauthors ? 'with ' + p.coauthors : '', p.year, p.venue].filter(Boolean).join(' · '),
        }),
        newItem: () => ({ category: sec.id, title: '', coauthors: '', year: '', venue: '', venueUrl: '', venueItalic: false, abstract: '', links: [] }),
        emptyText: 'No papers in this section.',
        onSaved: sync,
        onMove: sync,
      });
      panel.append(...section(sec.title + (sec.hidden ? ' (hidden)' : ''), 'Add paper', ed));
    });
  }

  // keep papers grouped in section order
  function sortPapers() {
    const r = state.content.research;
    const next = [];
    r.sections.forEach((s) => next.push(...r.papers.filter((p) => p.category === s.id)));
    r.papers.length = 0;
    next.forEach((p) => r.papers.push(p));
  }

  /* ---------- Teaching ---------- */
  const courseFields = [
    { key: 'title', label: 'Course title', required: true, placeholder: 'e.g. Development Economics: Field Experiment, PhD', hint: 'Add “, PhD” or “, Master” at the end if you like.' },
    { row: [
      { key: 'date', label: 'Term / year', required: true, placeholder: 'e.g. Fall 2026' },
      { key: 'institution', label: 'Institution', placeholder: 'KDI School of Public Policy and Management — South Korea' },
    ] },
  ];
  const newCourse = () => ({ date: '', title: '', institution: 'KDI School of Public Policy and Management — South Korea' });

  function renderTeaching(panel) {
    const t = state.content.teaching;
    panel.appendChild(h('p', { class: 'intro', text: 'The Teaching page. Categories appear as columns (two per row). Empty or hidden categories are not shown.' }));
    panel.appendChild(liveForm(t, [{ key: 'intro', label: 'Intro line at the top of the page' }]));

    const catEd = listEditor({
      items: t.sections,
      hideable: true,
      fields: [{ key: 'title', label: 'Category name', required: true, placeholder: 'e.g. Workshops' }],
      summary: (s) => ({ title: s.title, sub: (s.items || []).length + ' course(s)' }),
      newItem: () => ({ id: '', title: '', hidden: false, items: [] }),
      afterSave: (s) => { if (!s.id) s.id = uniqueId('sec-' + (R.slugify(s.title) || stamp()), t.sections.filter((x) => x !== s).map((x) => x.id)); },
      deleteMessage: (s) => 'The category “' + s.title + '”' + ((s.items || []).length ? ' and its ' + s.items.length + ' course(s)' : '') + ' will be deleted when you publish.',
      emptyText: 'No categories.',
    });
    panel.append(...section('Categories', 'Add category', catEd));

    const sum = (c) => ({ title: c.title, sub: [c.date, c.institution].filter(Boolean).join(' · ') });
    t.sections.forEach((s) => {
      s.items = s.items || [];
      panel.append(...section(s.title + (s.hidden ? ' (hidden)' : ''), 'Add course',
        listEditor({ items: s.items, fields: courseFields, summary: sum, newItem: newCourse, addAtTop: true, hideable: true, emptyText: 'No courses yet.' })));
    });
  }

  /* ---------- Resources ---------- */
  function renderResources(panel) {
    const r = state.content.resources;
    panel.appendChild(h('p', { class: 'intro', text: 'The Resources page. Empty or hidden groups are not shown.' }));
    panel.appendChild(liveForm(r, [{ key: 'intro', label: 'Intro line at the top of the page' }]));

    r.groups.forEach((g, gi) => {
      g.items = g.items || [];
      const ed = listEditor({
        items: g.items,
        hideable: true,
        fields: [
          { key: 'title', label: 'Title', required: true },
          { row: [
            { key: 'by', label: 'By (author / organisation)', placeholder: 'e.g. World Bank' },
            { key: 'url', label: 'Link', type: 'url', required: true, placeholder: 'https://…' },
          ] },
        ],
        summary: (it) => ({ title: it.title, sub: (it.by ? 'by ' + it.by + ' · ' : '') + it.url }),
        newItem: () => ({ title: '', by: '', url: '' }),
        emptyText: 'No links in this group.',
      });
      const dis = !!state.editing;
      const head = h('h2', { class: g.hidden ? 'is-hidden' : null },
        h('span', null, g.name, g.hidden ? h('span', { class: 'hidden-badge', text: 'Hidden' }) : null),
        h('span', { class: 'head-tools' },
          h('button', { type: 'button', class: 'icon-btn', title: 'Move group up', text: '↑', disabled: gi === 0 || dis, onclick: () => { [r.groups[gi - 1], r.groups[gi]] = [r.groups[gi], r.groups[gi - 1]]; render(); } }),
          h('button', { type: 'button', class: 'icon-btn', title: 'Move group down', text: '↓', disabled: gi === r.groups.length - 1 || dis, onclick: () => { [r.groups[gi + 1], r.groups[gi]] = [r.groups[gi], r.groups[gi + 1]]; render(); } }),
          h('button', { type: 'button', class: 'btn small', text: 'Rename', disabled: dis, onclick: () => renameGroup(g) }),
          h('button', { type: 'button', class: 'btn small', text: g.hidden ? 'Show group' : 'Hide group', disabled: dis, onclick: () => { g.hidden = !g.hidden; render(); } }),
          h('button', { type: 'button', class: 'btn small danger', text: 'Delete group', disabled: dis, onclick: () => deleteGroup(gi) }),
          h('button', { type: 'button', class: 'btn small', text: '+ Add link', onclick: () => ed._add() })));
      panel.append(head, ed);
    });

    panel.appendChild(h('div', { style: 'margin-top:2rem' },
      h('button', { type: 'button', class: 'btn', text: '+ Add new group', onclick: () => renameGroup(null) })));
  }

  async function renameGroup(g) {
    if (!notEditing()) return;
    const inp = h('input', { type: 'text', value: g ? g.name : '', placeholder: 'e.g. Data Sources' });
    const body = h('label', { class: 'field' }, h('span', { text: 'Group name' }), inp);
    setTimeout(() => inp.focus(), 50);
    const ok = await dialog(g ? 'Rename group' : 'New group', body, g ? 'Rename' : 'Add group');
    const name = inp.value.trim();
    if (!ok || !name) return;
    if (g) g.name = name; else state.content.resources.groups.push({ name, hidden: false, items: [] });
    render();
  }

  async function deleteGroup(gi) {
    if (!notEditing()) return;
    const g = state.content.resources.groups[gi];
    const ok = await dialog('Delete group?', '“' + g.name + '” and its ' + g.items.length + ' link(s) will be removed when you publish.', 'Delete');
    if (!ok) return;
    state.content.resources.groups.splice(gi, 1);
    render();
  }

  /* ---------- Fieldwork ---------- */
  function renderFieldwork(panel) {
    const f = state.content.fieldwork;
    panel.appendChild(h('p', { class: 'intro', text: 'Photos in the 3D gallery on the Fieldwork page, in order. The title and caption appear above the photo.' }));
    const ed = listEditor({
      items: f.photos,
      hideable: true,
      fields: [
        { key: 'image', label: 'Photo', type: 'image', required: true, folder: 'images', name: 'fieldwork' },
        { row: [
          { key: 'title', label: 'Title', required: true, placeholder: 'e.g. Afghan Refugees' },
          { key: 'description', label: 'Caption', placeholder: 'e.g. Refugee Camps' },
        ] },
        { key: 'alt', label: 'Image description (for screen readers / Google)', placeholder: 'Optional — the title is used if empty' },
      ],
      summary: (p) => ({ title: p.title, sub: p.description, thumb: p.image }),
      newItem: () => ({ image: '', title: '', description: '', alt: '' }),
      emptyText: 'No photos. The gallery needs at least one photo.',
    });
    panel.append(...section('Photos', 'Add photo', ed));
  }

  /* ---------- ImpactAI ---------- */
  function renderImpact(panel) {
    const m = state.content.impactai;
    panel.appendChild(h('p', { class: 'intro', text: 'Text on the ImpactAI page.' }));
    panel.appendChild(liveForm(m, [
      { key: 'tagline', label: 'Tagline (top line)' },
      { key: 'video', label: 'Video address (.mp4)', type: 'url' },
      (d) => pairList(d, { key: 'buttons', label: 'Buttons', a: 'label', b: 'url', aPlaceholder: 'Button text', bPlaceholder: 'https://…', addLabel: 'Add button' }),
      { key: 'heading', label: 'Heading' },
      { key: 'text', label: 'Paragraph', type: 'textarea' },
      (d) => pairList(d, { key: 'stats', label: 'Numbers line', a: 'value', b: 'label', aPlaceholder: 'e.g. 7,700+', bPlaceholder: 'e.g. RCTs', addLabel: 'Add number' }),
    ]));
  }

  /* ---------- CV ---------- */
  function renderCV(panel) {
    const path = 'cv/saqib_cv.pdf';
    const staged = state.uploads.get(path);
    panel.appendChild(h('p', { class: 'intro', text: 'The CV shown on the Bio page and linked from Research.' }));
    panel.appendChild(h('div', { class: 'card' },
      h('p', null, 'Current CV: ', h('a', { href: path, target: '_blank', rel: 'noopener', text: 'open ↗' })),
      staged ? h('p', null, h('b', { text: 'New CV ready: ' }), staged.name + ' (' + Math.round(staged.size / 1024) + ' KB) — it replaces the old one when you publish.') : null,
      h('div', { class: 'card-actions', style: 'justify-content:flex-start' },
        h('button', { type: 'button', class: 'btn', text: staged ? 'Choose a different PDF…' : 'Upload new CV (PDF)…', onclick: async () => {
          const file = await pickFile('application/pdf,.pdf');
          if (!file) return;
          if (!/\.pdf$/i.test(file.name)) { toast('Please choose a PDF file.', true); return; }
          try { await busy(() => stageUpload(path, file, file.name)); } catch (err) { toast(err.message, true); return; }
          render();
          toast('CV attached — click “Publish to website”.');
        } }),
        staged ? h('button', { type: 'button', class: 'btn', text: 'Remove', onclick: () => { state.uploads.delete(path); render(); } }) : null)));
  }

  /* =========================================================
     Pages & menu
     ========================================================= */
  const pageById = (id) => state.content.pages.find((p) => p.id === id);
  const pageByFile = (file) => state.content.pages.find((p) => p.file === file);

  function takenFileNames(exceptPage) {
    const names = R.RESERVED.slice();
    state.content.pages.forEach((p) => { if (p !== exceptPage) names.push(p.file.replace(/\.html$/, '')); });
    state.content.site.nav.forEach((n) => { if (!exceptPage || n.file !== exceptPage.file) names.push(n.file.replace(/\.html$/, '')); });
    return names;
  }

  function renderPages(panel) {
    if (state.pageView && pageById(state.pageView)) { renderPageBuilder(panel, pageById(state.pageView)); return; }
    state.pageView = null;
    const c = state.content;
    panel.appendChild(h('p', { class: 'intro', text: 'The menu at the top of every page. Change names and order, hide pages from the menu, or make new pages. Your original pages can be hidden but not deleted (their content is edited in the other tabs).' }));

    const ed = listEditor({
      items: c.site.nav,
      hideable: true,
      fields: [{ key: 'label', label: 'Name in the menu', required: true }],
      summary: (n) => ({ title: n.label, sub: n.file, badge: n.builtin ? null : 'Your page' }),
      canDelete: (n) => !n.builtin,
      deleteMessage: (n) => 'The page “' + n.label + '” (' + n.file + ') will be deleted from the website when you publish.',
      onDelete: (n) => { const p = pageByFile(n.file); if (p) c.pages.splice(c.pages.indexOf(p), 1); },
      afterSave: (n) => { const p = pageByFile(n.file); if (p && !p.title) p.title = n.label; },
      extraTools: (n) => {
        const p = pageByFile(n.file);
        return p ? [h('button', { type: 'button', class: 'btn small primary', text: 'Build page', disabled: !!state.editing, onclick: () => openBuilder(p.id) })] : [];
      },
      emptyText: 'The menu is empty.',
    });
    panel.append(...section('Menu', null, ed, [
      h('button', { type: 'button', class: 'btn primary', text: '+ New page', onclick: newPageDialog }),
    ]));

    panel.appendChild(h('p', { class: 'hint-line', text: 'Hidden pages still exist at their web address, but nobody sees them in the menu.' }));
  }

  function openBuilder(id) {
    if (!notEditing()) return;
    state.pageView = id;
    render();
    window.scrollTo(0, 0);
  }

  async function newPageDialog() {
    if (!notEditing()) return;
    const title = h('input', { type: 'text', placeholder: 'e.g. Talks, Projects, Media' });
    const list = h('div', { class: 'template-list' });
    let chosen = PB.TEMPLATES[0].id;
    PB.TEMPLATES.forEach((t, i) => {
      const r = h('input', { type: 'radio', name: 'tpl', value: t.id, checked: i === 0 });
      r.addEventListener('change', () => { chosen = t.id; });
      list.appendChild(h('label', { class: 'template' }, r, h('span', null, h('b', { text: t.name }), h('small', { text: t.desc }))));
    });
    const body = h('div', null,
      h('label', { class: 'field' }, h('span', { text: 'Page name *' }), title),
      h('div', { class: 'field' }, h('span', { text: 'Start from a template (you can change everything later)' }), list));
    setTimeout(() => title.focus(), 50);
    $('#dialog').classList.add('wide');
    const ok = await dialog('New page', body, 'Create page');
    $('#dialog').classList.remove('wide');
    const name = title.value.trim();
    if (!ok) return;
    if (!name) { toast('Give the page a name.', true); return; }
    const tpl = PB.TEMPLATES.find((t) => t.id === chosen);
    const base = R.slugify(name) || 'page';
    let s = base; let n = 2;
    const taken = takenFileNames(null);
    while (taken.includes(s)) s = base + '-' + (n++);
    const page = Object.assign({
      id: 'p' + stamp(), title: name, file: s + '.html', description: '',
      width: 'normal', align: 'left', showTitle: false, showFooter: true, noindex: false,
    }, tpl.page, { blocks: clone(tpl.blocks) });
    state.content.pages.push(page);
    state.content.site.nav.push({ label: name, file: page.file, builtin: false, hidden: false });
    openBuilder(page.id);
    toast('Page created from “' + tpl.name + '”. Edit the blocks, then publish.');
  }

  function renderPageBuilder(panel, page) {
    const c = state.content;
    const navItem = c.site.nav.find((n) => n.file === page.file);
    panel.appendChild(h('div', { class: 'builder-top' },
      h('button', { type: 'button', class: 'btn', text: '← All pages', onclick: () => { if (notEditing()) { state.pageView = null; render(); } } }),
      h('button', { type: 'button', class: 'btn', text: 'Preview page ↗', onclick: () => previewPage(page) })));

    panel.append(h('h2', null, h('span', { text: 'Page settings — ' + (page.title || '') })));
    let oldFile = page.file;
    const settings = liveForm(page, [
      { row: [
        { key: 'title', label: 'Page title', required: true, onChange: () => render() },
        { key: 'file', label: 'Web address (file name)', clean: (v) => (R.slugify(String(v).replace(/\.html$/, '')) || 'page') + '.html',
          hint: () => 'itssaqib.github.io/' + page.file,
          onChange: (d) => {
            const name = d.file.replace(/\.html$/, '');
            const taken = takenFileNames(page).filter((x) => x !== oldFile.replace(/\.html$/, ''));
            if (taken.includes(name)) {
              toast('That address is already used. Choose another name.', true);
              d.file = oldFile;
            }
            if (navItem) navItem.file = d.file;
            oldFile = d.file;
            render();
          } },
      ] },
      { key: 'description', label: 'Short description (for Google)', placeholder: 'Optional, one sentence' },
      { row: [
        { key: 'width', label: 'Page width', type: 'select', options: [{ value: 'narrow', label: 'Narrow (text)' }, { value: 'normal', label: 'Normal' }, { value: 'wide', label: 'Wide (photos)' }] },
        { key: 'align', label: 'Text alignment', type: 'select', options: [{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }] },
      ] },
      { key: 'showTitle', label: 'Show the page title at the top of the page', type: 'checkbox' },
      { key: 'showFooter', label: 'Show the contact icons at the bottom', type: 'checkbox' },
      { key: 'noindex', label: 'Hide this page from Google', type: 'checkbox' },
    ]);
    panel.appendChild(settings);
    if (navItem) {
      panel.appendChild(h('p', { class: 'hint-line' }, 'Menu name: ', h('b', { text: navItem.label }), navItem.hidden ? ' (hidden from the menu)' : '', ' — change it in “All pages”.'));
    }

    let nextType = 'text';
    const blocksEd = listEditor({
      items: page.blocks,
      hideable: true,
      fields: (d) => PB.byType[d.type] ? PB.byType[d.type].fields : [],
      summary: (b) => {
        const t = PB.byType[b.type] || { name: b.type, summary: () => '' };
        const thumb = t.thumb ? t.thumb(b) : (b.type === 'gallery' && b.images && b.images[0] ? b.images[0].src : null);
        return { title: t.name, sub: t.summary ? t.summary(b) : '', thumb: thumb || null };
      },
      newItem: () => PB.newBlock(nextType),
      extraTools: (b, i) => [h('button', { type: 'button', class: 'btn small', text: 'Copy', title: 'Duplicate this block', disabled: !!state.editing,
        onclick: () => { const cp = clone(b); page.blocks.splice(i + 1, 0, cp); render(); } })],
      emptyText: 'This page has no blocks yet. Click “+ Add block”.',
    });
    const addBtn = h('button', { type: 'button', class: 'btn primary', text: '+ Add block', onclick: async () => {
      if (!notEditing()) return;
      const t = await chooseBlockType();
      if (!t) return;
      nextType = t;
      blocksEd._add();
    } });
    panel.append(...section('Blocks (top to bottom)', null, blocksEd, [addBtn]));
  }

  function chooseBlockType() {
    const grid = h('div', { class: 'block-picker' });
    const d = $('#dialog');
    PB.TYPES.forEach((t) => {
      grid.appendChild(h('button', {
        type: 'submit', value: 'type:' + t.type, class: 'block-choice',
      }, h('b', { text: t.name }), h('small', { text: t.desc })));
    });
    d.classList.add('wide');
    return dialog('Add a block', grid, null).then((v) => {
      d.classList.remove('wide');
      return typeof v === 'string' && v.startsWith('type:') ? v.slice(5) : null;
    });
  }

  function previewPage(page) {
    let html = R.pageFile(page, state.content);
    const base = location.href.replace(/[^/]*([?#].*)?$/, '');
    html = html.replace('<head>', '<head>\n  <base href="' + base + '">');
    state.previews.forEach((url, path) => { html = html.split('"' + path + '"').join('"' + url + '"'); });
    const blob = new Blob([html], { type: 'text/html' });
    window.open(URL.createObjectURL(blob), '_blank');
  }

  /* =========================================================
     Publish
     ========================================================= */
  function checkContent() {
    const c = state.content;
    if (!R.visible(c.fieldwork.photos).length) return 'The Fieldwork gallery needs at least one visible photo.';
    for (const p of c.research.papers) if (!String(p.title || '').trim()) return 'A paper has no title.';
    for (const s of c.research.sections) if (!String(s.title || '').trim()) return 'A research section has no heading.';
    for (const s of c.teaching.sections) if (!String(s.title || '').trim()) return 'A teaching category has no name.';
    for (const n of c.site.nav) if (!String(n.label || '').trim()) return 'A menu item has no name.';
    const files = new Set();
    for (const p of c.pages) {
      if (!String(p.title || '').trim()) return 'A page has no title.';
      const name = p.file.replace(/\.html$/, '');
      if (!/^[a-z0-9-]+\.html$/.test(p.file) || R.RESERVED.includes(name)) return 'The page “' + p.title + '” has a web address that cannot be used: ' + p.file;
      if (files.has(p.file)) return 'Two pages use the same web address: ' + p.file;
      files.add(p.file);
    }
    return '';
  }

  function friendlyName(path, c) {
    const fixed = {
      'data/content.json': 'Website data', 'header.html': 'Site menu', 'index.html': 'Home page',
      'research.html': 'Research page', 'teaching.html': 'Teaching page', 'resources.html': 'Resources page',
      'field.html': 'Fieldwork page', 'impactai.html': 'ImpactAI page', 'cv/saqib_cv.pdf': 'CV (PDF)',
    };
    if (fixed[path]) return fixed[path];
    let m = path.match(/^papers\/(.+)\.html$/);
    if (m) { const s = c.research.sections.find((x) => x.id === m[1]); return 'Research — ' + (s ? s.title : m[1]); }
    m = path.match(/^teaching\/(.+)\.html$/);
    if (m) { const s = c.teaching.sections.find((x) => x.id === m[1]); return 'Teaching — ' + (s ? s.title : m[1]); }
    const p = c.pages.find((x) => x.file === path);
    if (p) return 'Page — ' + p.title;
    return path;
  }

  async function publish() {
    if (!notEditing() || !notBusy()) return;
    const problem = checkContent();
    if (problem) { toast(problem, true); return; }

    const btn = $('#publishBtn');
    btn.disabled = true;
    $('#discardBtn').disabled = true;
    const status = $('#changeStatus');
    status.textContent = 'Checking what changed…';

    try {
      let head = await headSha();
      let remoteData = (await getFile('data/content.json', head)).replace(/\r\n/g, '\n');
      // GitHub can report the branch a few seconds late right after a publish
      if (remoteData !== state.savedText && state.lastCommit && head !== state.lastCommit) {
        const cmp = await gh('GET', repoPath('/compare/' + head + '...' + state.lastCommit));
        if (cmp.status === 'ahead') { head = state.lastCommit; remoteData = state.savedText; }
      }
      const remoteMigrated = JSON.stringify(R.migrate(JSON.parse(remoteData)), null, 2) + '\n';
      if (remoteData !== state.savedText && remoteMigrated !== state.savedText) {
        await dialog('The website changed', 'Your website was updated somewhere else after you opened this editor. Reload the editor (your unsaved changes here will be lost) and make the change again.', 'OK', false);
        updateStatus();
        return;
      }

      const pages = {};
      for (const p of R.REGION_PAGES) pages[p] = (await getFile(p, head)).replace(/\r\n/g, '\n');
      const files = R.buildFiles(state.content, pages);

      // files that the generator owned before but not any more (deleted sections / pages)
      const before = R.generatedPaths(R.migrate(JSON.parse(remoteData)));
      const now = R.generatedPaths(state.content);
      const protectedFiles = R.BUILTIN_PAGES.map((p) => p.file);
      const toDelete = [];
      for (const path of before) {
        if (now.includes(path) || protectedFiles.includes(path)) continue;
        if ((await getFileOrNull(path, head)) != null) toDelete.push(path);
      }

      // a brand-new page must not overwrite a file that already exists
      for (const p of state.content.pages) {
        if (before.includes(p.file)) continue;
        if ((await getFileOrNull(p.file, head)) != null) {
          toast('A file called “' + p.file + '” already exists on your website. Give the page “' + p.title + '” another web address.', true);
          updateStatus();
          return;
        }
      }

      // keep only files that really change
      const changed = {};
      for (const [path, text] of Object.entries(files)) {
        const current = pages[path] != null ? pages[path] : await getFileOrNull(path, head);
        if (current !== text) changed[path] = text;
      }
      const uploadPaths = Array.from(state.uploads.keys());
      const list = Object.keys(changed).filter((p) => p !== 'data/content.json').map((p) => friendlyName(p, state.content))
        .concat(uploadPaths.map((p) => (p === 'cv/saqib_cv.pdf' ? 'CV (PDF)' : 'New file: ' + p)))
        .concat(toDelete.map((p) => 'Delete: ' + p));

      if (!Object.keys(changed).length && !uploadPaths.length && !toDelete.length) {
        state.savedText = contentText();
        toast('Nothing to publish — the website already has these changes.');
        updateStatus();
        return;
      }

      const body = h('div', null,
        h('p', { text: 'These parts of your website will be updated:' }),
        h('ul', null, (list.length ? list : ['Website data']).map((x) => h('li', { text: x }))),
        h('label', { class: 'field' }, h('span', { text: 'Short note (optional)' }), h('input', { type: 'text', id: 'commitMsg', placeholder: 'e.g. Added new working paper' })));
      const ok = await dialog('Publish to website?', body, 'Publish');
      if (!ok) { updateStatus(); return; }
      const note = (document.getElementById('commitMsg') || {}).value || '';

      status.textContent = 'Uploading…';
      const commit = await gh('GET', repoPath('/git/commits/' + head));
      const tree = [];
      let n = 0;
      const total = Object.keys(changed).length + uploadPaths.length;
      for (const [path, text] of Object.entries(changed)) {
        status.textContent = 'Uploading ' + (++n) + ' of ' + total + '…';
        const blob = await gh('POST', repoPath('/git/blobs'), { content: text, encoding: 'utf-8' });
        tree.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
      }
      for (const path of uploadPaths) {
        status.textContent = 'Uploading ' + (++n) + ' of ' + total + '…';
        const blob = await gh('POST', repoPath('/git/blobs'), { content: state.uploads.get(path).base64, encoding: 'base64' });
        tree.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
      }
      toDelete.forEach((path) => tree.push({ path, mode: '100644', type: 'blob', sha: null }));
      status.textContent = 'Saving…';
      const newTree = await gh('POST', repoPath('/git/trees'), { base_tree: commit.tree.sha, tree });
      const message = 'Website editor: ' + (note.trim() || ('update ' + list.slice(0, 3).join(', ') + (list.length > 3 ? '…' : '')));
      const newCommit = await gh('POST', repoPath('/git/commits'), { message, tree: newTree.sha, parents: [head] });
      await gh('PATCH', repoPath('/git/refs/heads/' + CFG.branch), { sha: newCommit.sha, force: false });

      state.savedText = changed['data/content.json'] || contentText();
      state.lastCommit = newCommit.sha;
      state.uploads.clear();
      updateStatus();
      await dialog('Published ✓', 'Your changes are saved. The website updates in about 1–2 minutes. If you still see the old version, press Ctrl + F5 on the page.', 'OK', false);
    } catch (err) {
      console.error(err);
      toast('Could not publish: ' + err.message, true);
      updateStatus();
    }
  }

  async function discard() {
    const ok = await dialog('Discard changes?', 'All changes you made since the last publish will be thrown away.', 'Discard');
    if (!ok) return;
    state.content = R.migrate(JSON.parse(state.savedText));
    state.uploads.clear();
    state.editing = null;
    if (state.pageView && !pageById(state.pageView)) state.pageView = null;
    render();
  }

  /* ---------- start ---------- */
  $('#loginBtn').addEventListener('click', () => {
    const t = $('#tokenInput').value.trim();
    if (!t) { showLogin('Paste your token first.'); return; }
    signIn(t, $('#rememberInput').checked);
  });
  $('#tokenInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('#loginBtn').click(); });
  $('#logoutBtn').addEventListener('click', async () => {
    if (isDirty() && !(await dialog('Log out?', 'You have changes that are not published. They will be lost.', 'Log out'))) return;
    storeToken('', false);
    state.token = ''; state.content = null;
    $('#tokenInput').value = '';
    showLogin();
  });
  $('#publishBtn').addEventListener('click', publish);
  $('#discardBtn').addEventListener('click', discard);

  const saved = readToken();
  if (saved) {
    $('#rememberInput').checked = !!(function () { try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; } })();
    signIn(saved, $('#rememberInput').checked);
  } else {
    showLogin();
  }
})();
