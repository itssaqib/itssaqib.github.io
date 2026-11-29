/* =========================================================
   Website generator
   Turns data/content.json into the HTML the site uses.
   The markup for existing pages matches the original pages
   exactly, so their design (styles.css / pages.css) does not
   change. New pages are built from "blocks" (see BLOCKS) that
   reuse the same site styles plus blocks.css.
   Used by admin.html (browser) and by the test scripts (node).
   ========================================================= */
(function (root) {
  'use strict';

  /* Original research sections (used to upgrade old data files) */
  const DEFAULT_SECTIONS = [
    { id: 'job', title: 'Job Market Paper', short: 'Job Market Paper', style: 'full' },
    { id: 'published', title: 'Publications', short: 'Publications', style: 'full' },
    { id: 'review', title: 'Under Review or R&R', short: 'Under Review', style: 'full' },
    { id: 'working', title: 'Working Papers', short: 'Working Papers', style: 'full' },
    { id: 'wip', title: 'Work in Progress', short: 'Work in Progress', style: 'compact' },
    { id: 'future', title: 'Future Projects', short: 'Future Projects', style: 'compact' },
    { id: 'other', title: 'Other Publications', short: 'Other', style: 'full' },
  ];

  /* Pages that exist as hand-made files. They can be renamed in the menu,
     hidden or reordered, but not deleted. */
  const BUILTIN_PAGES = [
    { label: 'Home', file: 'index.html' },
    { label: 'Bio', file: 'bio.html' },
    { label: 'Research', file: 'research.html' },
    { label: 'Teaching', file: 'teaching.html' },
    { label: 'Resources', file: 'resources.html' },
    { label: 'ImpactAI', file: 'impactai.html' },
    { label: 'Fieldwork', file: 'field.html' },
  ];

  /* File names a new page may never use */
  const RESERVED = ['index', 'bio', 'research', 'teaching', 'resources', 'impactai', 'field', 'admin',
    'header', 'footer', 'googled59b5fe89facf0f4', '404', 'readme', 'styles', 'pages', 'scripts'];

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function attr(s) {
    return esc(s).replace(/"/g, '&quot;');
  }

  // single quotes inside onclick="openLink('...')"
  function jsStr(s) {
    return attr(String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
  }

  const visible = (list) => (list || []).filter((x) => x && !x.hidden);
  const isExternal = (u) => /^(https?:)?\/\//i.test(u || '') || /^mailto:|^tel:/i.test(u || '');
  const target = (u) => (isExternal(u) || /\.pdf(\?|#|$)/i.test(u || '') ? ' target="_blank" rel="noopener"' : '');

  function slugify(s) {
    return String(s || '').toLowerCase()
      .normalize('NFKD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  }

  /* Inline formatting: *italic*  **bold**  [link text](url) */
  function inline(text) {
    let s = esc(String(text || ''));
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => {
      const url = u.replace(/&amp;/g, '&');
      const tgt = /^https?:\/\//i.test(url) ? ' target="_blank" rel="noopener"' : '';
      return '<a href="' + attr(url) + '"' + tgt + '>' + t + '</a>';
    });
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    return s;
  }

  /* Mini formatting used in the original long text fields (home bio):
     blank line = <br><br> inside one paragraph (matches the original markup) */
  function md(text, indent) {
    const pad = indent || '';
    const s = inline(String(text || '').replace(/\r\n?/g, '\n').trim());
    return s
      .split(/\n\s*\n/)
      .map((para) => pad + para.split('\n').map((l) => l.trim()).join('<br>'))
      .join('\n' + pad + '<br><br>\n');
  }

  /* Text for new pages: blank line = new <p>; lines starting with "- " = bullet list */
  function mdBlocks(text, indent) {
    const pad = indent || '';
    const paras = String(text || '').replace(/\r\n?/g, '\n').trim().split(/\n\s*\n/).filter((p) => p.trim());
    return paras.map((p) => {
      const lines = p.split('\n').map((l) => l.trim());
      if (lines.every((l) => /^[-•*]\s+/.test(l))) {
        return pad + '<ul>\n' + lines.map((l) => pad + '  <li>' + inline(l.replace(/^[-•*]\s+/, '')) + '</li>').join('\n') + '\n' + pad + '</ul>';
      }
      if (lines.every((l) => /^\d+[.)]\s+/.test(l))) {
        return pad + '<ol>\n' + lines.map((l) => pad + '  <li>' + inline(l.replace(/^\d+[.)]\s+/, '')) + '</li>').join('\n') + '\n' + pad + '</ol>';
      }
      return pad + '<p>' + lines.map(inline).join('<br>') + '</p>';
    }).join('\n');
  }

  /* =========================================================
     Upgrade older data files to the current structure
     ========================================================= */
  function migrate(c) {
    c = c || {};
    c.version = 2;
    c.site = c.site || {};
    if (!Array.isArray(c.site.nav)) {
      c.site.nav = BUILTIN_PAGES.map((p) => ({ label: p.label, file: p.file, builtin: true, hidden: false }));
    }
    c.pages = Array.isArray(c.pages) ? c.pages : [];

    c.home = c.home || {};
    c.home.affiliations = c.home.affiliations || [];
    c.home.paperLink = c.home.paperLink || { label: 'Read Paper', url: '' };

    c.research = c.research || {};
    c.research.papers = c.research.papers || [];
    if (!Array.isArray(c.research.sections)) {
      c.research.sections = DEFAULT_SECTIONS.map((s) => Object.assign({ hidden: false }, s));
    }
    if (c.research.intro == null) {
      c.research.intro = 'Political economy of conflict, development, and state capacity, with a focus on Pakistan.';
    }
    if (!Array.isArray(c.research.links)) {
      c.research.links = [
        { label: 'Google Scholar', url: 'https://scholar.google.com/citations?user=ISLPJjgAAAAJ&hl=en' },
        { label: 'CV', url: 'cv/saqib_cv.pdf' },
      ];
    }
    c.research.papers.forEach((p) => { p.links = p.links || []; });

    c.teaching = c.teaching || {};
    if (!Array.isArray(c.teaching.sections)) {
      c.teaching.sections = [
        { id: 'instructor', title: 'Instructor', hidden: false, items: c.teaching.instructor || [] },
        { id: 'teaching_assistant', title: 'Teaching Assistant', hidden: false, items: c.teaching.assistant || [] },
      ];
      delete c.teaching.instructor;
      delete c.teaching.assistant;
    }
    if (c.teaching.intro == null) {
      c.teaching.intro = 'Econometrics, impact evaluation, and research skills for graduate students and policy professionals.';
    }

    c.resources = c.resources || { intro: '', groups: [] };
    c.resources.groups = c.resources.groups || [];
    c.fieldwork = c.fieldwork || { photos: [] };
    c.fieldwork.photos = c.fieldwork.photos || [];
    c.impactai = c.impactai || {};
    c.impactai.buttons = c.impactai.buttons || [];
    c.impactai.stats = c.impactai.stats || [];
    return c;
  }

  /* =========================================================
     Existing pages
     ========================================================= */
  const GEN_NOTE = '<!-- Generated by admin.html from data/content.json — edit with the admin page -->';

  /* ---------- Header / menu (header.html) ---------- */
  function headerFile(c) {
    const out = [
      '<header>',
      '  <h1 class="my-title">Saqib Hussain</h1>',
      '</header>',
      '',
      '<div class="gray-line"></div>',
      '<nav>',
    ];
    visible(c.site.nav).forEach((n) => out.push('  <a href="' + attr(n.file) + '">' + esc(n.label) + '</a>'));
    out.push('</nav>', '<div class="gray-line"></div>');
    return out.join('\n') + '\n';
  }

  /* ---------- Research: papers/<section>.html ---------- */
  function coauthorText(p) {
    let t = '';
    if (p.coauthors) t += '(with ' + p.coauthors + ')';
    if (p.year) t += (t ? '. ' : '') + p.year + '.';
    return t;
  }

  function paperHTML(p, opts) {
    const o = opts || {};
    const out = [];
    out.push('<article class="paper">');
    out.push('  <h3 class="paper-title">' + esc(p.title) + '</h3>');

    const co = o.sub != null ? o.sub : coauthorText(p);
    if (co || p.venue) {
      out.push('  <div class="paper-meta">');
      if (co) out.push('    <span class="coauthor">' + esc(co) + '</span>');
      if (p.venue) {
        const name = p.venueItalic ? '<em>' + esc(p.venue) + '</em>' : esc(p.venue);
        out.push('    <span class="journal-name">');
        if (p.venueUrl) {
          out.push('      <a href="' + attr(p.venueUrl) + '" target="_blank" rel="noopener">' + name + '</a>');
        } else {
          out.push('      <span class="journal">' + name + '</span>');
        }
        out.push('    </span>');
      }
      out.push('  </div>');
    } else if (p.category === 'job') {
      // keeps the same small gap under the job market paper title as before
      out.push('  <div class="paper-meta">');
      out.push('  </div>');
    }

    const links = visible(p.links).filter((l) => l.url);
    if (p.abstract || links.length) {
      out.push('  <div class="button-container-papers">');
      if (p.abstract) out.push('    <button class="expand-btn abstract-toggle">' + esc(o.toggleLabel || 'Abstract') + '</button>');
      links.forEach((l) => {
        out.push('    <button class="expand-btn" onclick="openLink(\'' + jsStr(l.url) + '\')">' + esc(l.label || 'Link') + '</button>');
      });
      out.push('  </div>');
    }

    if (p.abstract) {
      out.push('  <div class="abstract-box">');
      out.push('    ' + (o.richAbstract ? inline(p.abstract) : esc(p.abstract)));
      out.push('  </div>');
    }
    out.push('</article>');
    return out.join('\n');
  }

  function papersFile(papers, sectionId) {
    const list = visible(papers).filter((p) => p.category === sectionId);
    const body = list.map((p) => paperHTML(p)).join('\n\n');
    return GEN_NOTE + '\n' + (body ? body + '\n' : '');
  }

  function researchSectionsShown(c) {
    return visible(c.research.sections).filter((s) => visible(c.research.papers).some((p) => p.category === s.id));
  }

  function researchRegion(c) {
    const r = c.research;
    const shown = researchSectionsShown(c);
    const out = [];
    out.push('    <!-- Jump links -->');
    out.push('    <nav class="jump" aria-label="Research sections">');
    shown.forEach((s) => out.push('      <a href="#s-' + attr(s.id) + '">' + esc(s.short || s.title) + '</a>'));
    out.push('    </nav>');
    out.push('');
    out.push('    <!-- Intro -->');
    out.push('    <div class="page-intro centered">');
    out.push('      <p>' + esc(r.intro) + '</p>');
    const links = visible(r.links).filter((l) => l.url);
    if (links.length) {
      out.push('      <p class="intro-links">');
      links.forEach((l, i) => {
        if (i) out.push('        <span class="sep">/</span>');
        out.push('        <a href="' + attr(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + '</a>');
      });
      out.push('      </p>');
    }
    out.push('    </div>');
    out.push('');
    out.push('    <!-- Paper content lives in papers/*.html -->');
    shown.forEach((s, i) => {
      if (i) out.push('');
      out.push('    <section class="block" id="s-' + attr(s.id) + '">');
      out.push('      <h2>' + esc(s.title) + '</h2>');
      out.push('      <div class="paper-list' + (s.style === 'compact' ? ' compact' : '') + '" id="' + attr(s.id) + '" data-include="papers/' + attr(s.id) + '.html"></div>');
      out.push('    </section>');
    });
    return out.join('\n');
  }

  /* ---------- Teaching: teaching/<section>.html ---------- */
  function coursesFile(courses) {
    const out = [GEN_NOTE, '<ul class="course-list">'];
    visible(courses).forEach((c) => {
      out.push('  <li class="course-item">');
      out.push('    <span class="date">' + esc(c.date) + '</span>');
      out.push('    <span class="title">' + esc(c.title) + '</span>');
      out.push('    <span class="institution">' + esc(c.institution) + '</span>');
      out.push('  </li>');
    });
    out.push('</ul>');
    return out.join('\n') + '\n';
  }

  function teachingRegion(c) {
    const t = c.teaching;
    const shown = visible(t.sections).filter((s) => visible(s.items).length);
    const out = [];
    out.push('    <!-- Intro -->');
    out.push('    <div class="page-intro">');
    out.push('      <p>' + esc(t.intro) + '</p>');
    out.push('    </div>');
    out.push('');
    out.push('    <!-- Course content lives in teaching/*.html -->');
    out.push('    <div class="teach-grid">');
    shown.forEach((s, i) => {
      if (i) out.push('');
      out.push('      <section class="block">');
      out.push('        <h2>' + esc(s.title) + '</h2>');
      out.push('        <div class="timeline" id="' + attr(s.id) + '" data-include="teaching/' + attr(s.id) + '.html"></div>');
      out.push('      </section>');
    });
    out.push('    </div>');
    return out.join('\n');
  }

  /* ---------- Home: region inside index.html ---------- */
  function homeRegion(h) {
    const out = [];
    out.push('  <section>');
    out.push('    <div class="bio-text">');
    out.push('');
    out.push('      <!-- Affiliations -->');
    out.push('      <p class="affiliations">');
    visible(h.affiliations).forEach((a, i) => {
      if (i) out.push('        <span class="separator">|</span>');
      out.push('        <a href="' + attr(a.url) + '" target="_blank" rel="noopener">' + esc(a.name) + '</a>');
    });
    out.push('      </p>');
    out.push('');
    out.push('      <!-- Short Bio -->');
    out.push('      <p class="short-bio">');
    out.push(md(h.shortBio, '        '));
    if (h.paperLink && h.paperLink.url) {
      out.push('        <span class="journal-name">');
      out.push('          <a href="' + attr(h.paperLink.url) + '" target="_blank" rel="noopener">' + esc(h.paperLink.label || 'Read Paper') + '</a>');
      out.push('        </span>');
    }
    out.push('      </p>');
    if (h.extraBio && h.extraBio.trim()) {
      out.push('');
      out.push('      <!-- Expand Bio Button -->');
      out.push('      <button class="expand-btn" type="button" onclick="toggleBio(this)">Read More</button>');
      out.push('');
      out.push('      <!-- Extra Bio -->');
      out.push('      <div class="extra-bio">');
      out.push('        <p class="extra-text">');
      out.push(md(h.extraBio, '          '));
      out.push('        </p>');
      out.push('      </div>');
    }
    out.push('');
    out.push('    </div>');
    out.push('');
    out.push('    <!-- Image -->');
    out.push('    <div class="image-holder">');
    out.push('      <img src="' + attr(h.photo) + '" alt="Portrait of Saqib Hussain">');
    out.push('    </div>');
    out.push('  </section>');
    return out.join('\n');
  }

  /* ---------- Resources: region inside resources.html ---------- */
  function resCards(items, pad) {
    const out = [];
    visible(items).forEach((it) => {
      out.push(pad + '<a class="res-card" href="' + attr(it.url) + '"' + (isExternal(it.url) || /\.pdf/i.test(it.url) ? ' target="_blank" rel="noopener"' : '') + '>');
      out.push(pad + '  <span class="res-title">' + esc(it.title) + '</span>');
      out.push(pad + '  <span class="res-by">' + (it.by ? 'by ' + esc(it.by) : '') + '</span>');
      out.push(pad + '  <span class="res-host"></span>');
      out.push(pad + '</a>');
    });
    return out;
  }

  function resourcesRegion(r) {
    const out = [];
    out.push('    <!-- Intro -->');
    out.push('    <div class="page-intro">');
    out.push('      <p>' + esc(r.intro) + '</p>');
    out.push('    </div>');
    out.push('');
    out.push('    <!-- Search -->');
    out.push('    <div class="search-wrap">');
    out.push('      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><line x1="16.5" y1="16.5" x2="21" y2="21"></line></svg>');
    out.push('      <input id="resourceSearch" class="search-input" type="search" placeholder="Search" aria-label="Search resources" autocomplete="off">');
    out.push('    </div>');
    out.push('    <p class="no-results">No resources match your search.</p>');
    visible(r.groups).filter((g) => visible(g.items).length).forEach((g) => {
      out.push('');
      out.push('    <section class="block res-block">');
      out.push('      <h2>' + esc(g.name) + '</h2>');
      out.push('      <div class="res-list">');
      out.push(...resCards(g.items, '        '));
      out.push('      </div>');
      out.push('    </section>');
    });
    return out.join('\n');
  }

  /* ---------- Fieldwork: region inside field.html ---------- */
  function fieldRegion(f) {
    const out = [];
    visible(f.photos).forEach((p, i) => {
      if (i) out.push('');
      out.push('          <div class="coverflow-item" data-title="' + attr(p.title) + '" data-description="' + attr(p.description) + '">');
      out.push('            <div class="cover image-loading">');
      out.push('              <img src="' + attr(p.image) + '" alt="' + attr(p.alt || p.title) + '" loading="lazy">');
      out.push('            </div>');
      out.push('            <div class="reflection"></div>');
      out.push('          </div>');
    });
    return out.join('\n');
  }

  /* ---------- ImpactAI: region inside impactai.html ---------- */
  function statsLine(stats, pad) {
    const out = [pad + '<p class="impact-stats">'];
    visible(stats).forEach((s, i) => {
      if (i) out.push(pad + '  &nbsp;&nbsp;|&nbsp;&nbsp;');
      out.push(pad + '  <strong>' + esc(s.value) + '</strong> ' + esc(s.label));
    });
    out.push(pad + '</p>');
    return out;
  }

  function impactRegion(m) {
    const out = [];
    out.push('  <p class="impact-tagline">' + esc(m.tagline) + '</p>');
    out.push('  <div class="gray-line-small"></div>');
    out.push('');
    out.push('  <div class="impact-logos">');
    out.push('    <img src="photo/wblogo.png" alt="World Bank logo" height="25">');
    out.push('    <img src="photo/googlelogo.svg" alt="Google logo" height="25">');
    out.push('  </div>');
    out.push('');
    out.push('  <div class="video-container">');
    out.push('    <video class="video-embed" controls autoplay muted loop playsinline>');
    out.push('      <source src="' + attr(m.video) + '" type="video/mp4">');
    out.push('    </video>');
    out.push('  </div>');
    out.push('');
    out.push('  <div class="impact-buttons button-container-papers">');
    visible(m.buttons).forEach((b) => {
      out.push('    <a href="' + attr(b.url) + '" target="_blank" rel="noopener noreferrer" class="expand-btn">' + esc(b.label) + '</a>');
    });
    out.push('  </div>');
    out.push('');
    out.push('  <h3 class="impact-heading">' + esc(m.heading) + '</h3>');
    out.push('');
    out.push('  <div class="impact-text">');
    out.push('    <p>');
    out.push('      ' + esc(m.text));
    out.push('    </p>');
    out.push('  </div>');
    out.push('');
    out.push(...statsLine(m.stats, '  '));
    return out.join('\n');
  }

  /* =========================================================
     New pages: blocks
     Each block renders to plain HTML using the site's own
     classes where possible (paper list, timeline, link list,
     stats line, PDF holder) so new pages look like the rest.
     ========================================================= */
  function videoEmbed(url) {
    const u = String(url || '').trim();
    let m = u.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/i);
    if (m) return '<iframe src="https://www.youtube-nocookie.com/embed/' + attr(m[1]) + '" title="Video" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe>';
    m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/i);
    if (m) return '<iframe src="https://player.vimeo.com/video/' + attr(m[1]) + '" title="Video" loading="lazy" allow="fullscreen; picture-in-picture" allowfullscreen></iframe>';
    if (!u) return '';
    return '<video controls playsinline preload="metadata"><source src="' + attr(u) + '"></video>';
  }

  function figure(img, opts, pad) {
    const o = opts || {};
    const out = [];
    out.push(pad + '<figure class="cp-figure' + (o.bw ? ' cp-bw' : '') + '">');
    const tag = '<img src="' + attr(img.src) + '" alt="' + attr(img.alt || img.caption || '') + '" loading="lazy">';
    out.push(pad + '  ' + (img.link ? '<a href="' + attr(img.link) + '"' + target(img.link) + '>' + tag + '</a>' : tag));
    if (img.caption) out.push(pad + '  <figcaption>' + inline(img.caption) + '</figcaption>');
    out.push(pad + '</figure>');
    return out;
  }

  const BLOCKS = {
    heading(b, P) {
      const lvl = b.level === 'h3' ? 'h3' : 'h2';
      const cls = 'cp-heading' + (lvl === 'h3' ? ' cp-h3' : '') + (b.line === false ? ' no-line' : '') + (b.align === 'center' ? ' center' : '');
      return [P + '<' + lvl + ' class="' + cls + '"' + (b.anchor ? ' id="' + attr(slugify(b.anchor)) + '"' : '') + '>' + esc(b.text) + '</' + lvl + '>'];
    },
    text(b, P) {
      return [P + '<div class="cp-text' + (b.align === 'center' ? ' center' : '') + (b.justify ? ' justify' : '') + '">', mdBlocks(b.text, P + '  '), P + '</div>'];
    },
    lead(b, P) {
      return [P + '<p class="cp-lead' + (b.align === 'left' ? '' : ' center') + '">' + inline(b.text) + '</p>'];
    },
    image(b, P) {
      if (!b.src) return [];
      return [P + '<div class="cp-image size-' + attr(b.size || 'm') + ' align-' + attr(b.align || 'center') + '">',
        ...figure(b, { bw: b.bw }, P + '  '), P + '</div>'];
    },
    imageText(b, P) {
      const out = [P + '<div class="cp-split img-' + (b.side === 'right' ? 'right' : 'left') + '">'];
      if (b.src) out.push(...figure(b, { bw: b.bw }, P + '  '));
      out.push(P + '  <div class="cp-text">');
      if (b.title) out.push(P + '    <h3 class="cp-split-title">' + esc(b.title) + '</h3>');
      out.push(mdBlocks(b.text, P + '    '));
      out.push(P + '  </div>');
      out.push(P + '</div>');
      return out;
    },
    gallery(b, P) {
      const imgs = visible(b.images).filter((i) => i.src);
      if (!imgs.length) return [];
      const out = [P + '<div class="cp-gallery cols-' + attr(b.columns || '3') + (b.bw ? ' cp-bw' : '') + '">'];
      imgs.forEach((i) => out.push(...figure(i, {}, P + '  ')));
      out.push(P + '</div>');
      return out;
    },
    video(b, P) {
      const v = videoEmbed(b.url);
      if (!v) return [];
      const out = [P + '<div class="cp-video">', P + '  ' + v, P + '</div>'];
      if (b.caption) out.push(P + '<p class="cp-caption">' + inline(b.caption) + '</p>');
      return out;
    },
    pdf(b, P) {
      if (!b.url) return [];
      return [P + '<div class="pdf-container cp-pdf">',
        P + '  <iframe class="pdf-embed" src="' + attr(b.url) + '#toolbar=0&amp;navpanes=0&amp;view=FitH" title="' + attr(b.title || 'PDF') + '"></iframe>',
        P + '</div>',
        P + '<p class="pdf-fallback"><a href="' + attr(b.url) + '" target="_blank" rel="noopener">' + esc(b.linkText || 'Open PDF in a new tab') + '</a></p>'];
    },
    buttons(b, P) {
      const items = visible(b.items).filter((x) => x.url);
      if (!items.length) return [];
      const out = [P + '<div class="cp-buttons button-container-papers align-' + attr(b.align || 'left') + '">'];
      items.forEach((x) => out.push(P + '  <a class="expand-btn" href="' + attr(x.url) + '"' + target(x.url) + '>' + esc(x.label || 'Link') + '</a>'));
      out.push(P + '</div>');
      return out;
    },
    links(b, P) {
      if (!visible(b.items).length) return [];
      return [P + '<div class="res-list cp-links">', ...resCards(b.items, P + '  '), P + '</div>'];
    },
    items(b, P) {
      const list = visible(b.items).filter((x) => x.title);
      if (!list.length) return [];
      const out = [P + '<div class="paper-list' + (b.compact ? ' compact' : '') + ' cp-items">'];
      list.forEach((x) => {
        const p = {
          title: x.title, venue: x.meta2 || '', venueUrl: x.meta2Url || '', venueItalic: !!x.italic,
          abstract: x.details || '', links: x.links || [],
        };
        out.push(paperHTML(p, { sub: x.meta || '', toggleLabel: b.toggleLabel || 'Details', richAbstract: true })
          .split('\n').map((l) => P + '  ' + l).join('\n'));
      });
      out.push(P + '</div>');
      return out;
    },
    timeline(b, P) {
      const list = visible(b.items);
      if (!list.length) return [];
      const out = [P + '<div class="timeline cp-timeline">', P + '  <ul class="course-list">'];
      list.forEach((x) => {
        out.push(P + '    <li class="course-item">');
        out.push(P + '      <span class="date">' + esc(x.date) + '</span>');
        out.push(P + '      <span class="title">' + (x.url ? '<a href="' + attr(x.url) + '"' + target(x.url) + '>' + esc(x.title) + '</a>' : esc(x.title)) + '</span>');
        if (x.sub) out.push(P + '      <span class="institution">' + inline(x.sub) + '</span>');
        out.push(P + '    </li>');
      });
      out.push(P + '  </ul>', P + '</div>');
      return out;
    },
    quote(b, P) {
      const out = [P + '<blockquote class="cp-quote">', P + '  <p>' + inline(b.text) + '</p>'];
      if (b.author) out.push(P + '  <cite>' + inline(b.author) + '</cite>');
      out.push(P + '</blockquote>');
      return out;
    },
    stats(b, P) {
      if (!visible(b.items).length) return [];
      return statsLine(b.items, P);
    },
    columns(b, P) {
      return [P + '<div class="cp-cols">',
        P + '  <div class="cp-text">', (b.leftTitle ? P + '    <h3 class="cp-split-title">' + esc(b.leftTitle) + '</h3>\n' : '') + mdBlocks(b.left, P + '    '), P + '  </div>',
        P + '  <div class="cp-text">', (b.rightTitle ? P + '    <h3 class="cp-split-title">' + esc(b.rightTitle) + '</h3>\n' : '') + mdBlocks(b.right, P + '    '), P + '  </div>',
        P + '</div>'];
    },
    divider(b, P) {
      return [b.style === 'short' ? P + '<div class="gray-line-small"></div>' : P + '<hr class="cp-divider">'];
    },
    spacer(b, P) {
      return [P + '<div class="cp-space size-' + attr(b.size || 'm') + '"></div>'];
    },
    note(b, P) {
      const out = [P + '<div class="cp-note">'];
      if (b.label) out.push(P + '  <span class="cp-note-label">' + esc(b.label) + '</span>');
      out.push(mdBlocks(b.text, P + '  '));
      out.push(P + '</div>');
      return out;
    },
    faq(b, P) {
      const list = visible(b.items).filter((x) => x.q);
      if (!list.length) return [];
      const out = [P + '<div class="cp-faq">'];
      list.forEach((x) => {
        out.push(P + '  <details>');
        out.push(P + '    <summary>' + esc(x.q) + '</summary>');
        out.push(P + '    <div class="cp-text">');
        out.push(mdBlocks(x.a, P + '      '));
        out.push(P + '    </div>');
        out.push(P + '  </details>');
      });
      out.push(P + '</div>');
      return out;
    },
    table(b, P) {
      const rows = String(b.rows || '').split('\n').map((r) => r.trim()).filter(Boolean)
        .map((r) => r.split('|').map((c) => c.trim()));
      if (!rows.length) return [];
      const out = [P + '<div class="cp-table-wrap">', P + '  <table class="cp-table">'];
      let body = rows;
      if (b.header !== false) {
        out.push(P + '    <thead><tr>' + rows[0].map((c) => '<th>' + inline(c) + '</th>').join('') + '</tr></thead>');
        body = rows.slice(1);
      }
      out.push(P + '    <tbody>');
      body.forEach((r) => out.push(P + '      <tr>' + r.map((c) => '<td>' + inline(c) + '</td>').join('') + '</tr>'));
      out.push(P + '    </tbody>', P + '  </table>');
      if (b.caption) out.push(P + '  <p class="cp-caption">' + inline(b.caption) + '</p>');
      out.push(P + '</div>');
      return out;
    },
    contact(b, P) {
      const out = [P + '<div class="cp-contact">'];
      if (b.email) out.push(P + '  <p><span class="cp-contact-label">Email</span><a href="mailto:' + attr(b.email) + '">' + esc(b.email) + '</a></p>');
      if (b.phone) out.push(P + '  <p><span class="cp-contact-label">Phone</span><a href="tel:' + attr(String(b.phone).replace(/[^\d+]/g, '')) + '">' + esc(b.phone) + '</a></p>');
      if (b.address) out.push(P + '  <p><span class="cp-contact-label">Address</span>' + esc(b.address).replace(/\n/g, '<br>') + '</p>');
      if (b.extra) out.push(P + '  <p><span class="cp-contact-label">' + esc(b.extraLabel || 'Other') + '</span>' + inline(b.extra) + '</p>');
      out.push(P + '</div>');
      return out;
    },
    people(b, P) {
      const list = visible(b.items).filter((x) => x.name);
      if (!list.length) return [];
      const out = [P + '<div class="cp-people">'];
      list.forEach((x) => {
        out.push(P + '  <div class="cp-person">');
        if (x.photo) out.push(P + '    <img src="' + attr(x.photo) + '" alt="' + attr(x.name) + '" loading="lazy">');
        out.push(P + '    <span class="cp-person-name">' + (x.url ? '<a href="' + attr(x.url) + '"' + target(x.url) + '>' + esc(x.name) + '</a>' : esc(x.name)) + '</span>');
        if (x.role) out.push(P + '    <span class="cp-person-role">' + esc(x.role) + '</span>');
        out.push(P + '  </div>');
      });
      out.push(P + '</div>');
      return out;
    },
    embed(b, P) {
      if (!b.url) return [];
      return [P + '<div class="cp-embed size-' + attr(b.height || 'm') + '">',
        P + '  <iframe src="' + attr(b.url) + '" title="' + attr(b.title || 'Embedded content') + '" loading="lazy" allowfullscreen></iframe>',
        P + '</div>'];
    },
    html(b, P) {
      return b.code ? [P + '<div class="cp-html">', String(b.code), P + '</div>'] : [];
    },
  };

  function blockHTML(b, pad) {
    const fn = BLOCKS[b.type];
    if (!fn) return '';
    const lines = fn(b, pad);
    return lines.filter((l) => l !== '').join('\n');
  }

  function pageFile(page, c) {
    const pad = '    ';
    const blocks = visible(page.blocks).map((b) => blockHTML(b, pad)).filter(Boolean);
    const title = page.title || 'Page';
    const out = [];
    out.push('<!DOCTYPE html>');
    out.push('<html lang="en">');
    out.push('<head>');
    out.push('  <meta charset="UTF-8">');
    out.push('  <meta name="viewport" content="width=device-width, initial-scale=1.0">');
    out.push('  <title>' + esc(title) + ' | Saqib</title>');
    if (page.description) out.push('  <meta name="description" content="' + attr(page.description) + '">');
    if (page.noindex) out.push('  <meta name="robots" content="noindex">');
    out.push('  <link rel="icon" type="image/png" href="photo/icon.png">');
    out.push('');
    out.push('  <!-- Font: Jost -->');
    out.push('  <link rel="preconnect" href="https://fonts.googleapis.com">');
    out.push('  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>');
    out.push('  <link href="https://fonts.googleapis.com/css2?family=Jost:ital,wght@0,200..700;1,200..700&display=swap" rel="stylesheet">');
    out.push('');
    out.push('  <!-- Main CSS -->');
    out.push('  <link href="styles.css" rel="stylesheet">');
    out.push('  <link href="pages.css" rel="stylesheet">');
    out.push('  <link href="blocks.css" rel="stylesheet">');
    out.push('</head>');
    out.push('<body>');
    out.push('  ' + GEN_NOTE);
    out.push('');
    out.push('  <!-- Header placeholder -->');
    out.push('  <div id="header-placeholder"></div>');
    out.push('');
    out.push('  <!-- Custom cursor -->');
    out.push('  <div class="cursor"></div>');
    out.push('');
    out.push('  <!-- Theme toggle button -->');
    out.push('  <button id="themeToggle" type="button" onclick="toggleTheme()" aria-label="Switch to dark theme">🌙</button>');
    out.push('');
    out.push('  <main class="page cp-page width-' + attr(page.width || 'normal') + ' text-' + attr(page.align || 'left') + '">');
    if (page.showTitle) out.push('    <h1 class="cp-title">' + esc(title) + '</h1>');
    if (blocks.length) out.push(blocks.join('\n\n'));
    out.push('  </main>');
    if (page.showFooter !== false) {
      out.push('');
      out.push('  <!-- Footer placeholder -->');
      out.push('  <div id="footer-placeholder"></div>');
    }
    out.push('');
    out.push('  <!-- Scripts -->');
    out.push('  <script src="scripts.js" defer></script>');
    out.push('  <script src="pages.js" defer></script>');
    out.push('</body>');
    out.push('</html>');
    return out.join('\n') + '\n';
  }

  /* ---------- Region replacement inside a whole page ---------- */
  function replaceRegion(html, name, inner) {
    const start = '<!-- admin:' + name + ' -->';
    const end = '<!-- /admin:' + name + ' -->';
    const a = html.indexOf(start);
    const b = html.indexOf(end);
    if (a < 0 || b < 0 || b < a) {
      throw new Error('Marker "' + start + '" not found in page — the page was edited by hand.');
    }
    return html.slice(0, a + start.length) + '\n' + inner + '\n' + html.slice(b);
  }

  const REGION_PAGES = ['index.html', 'resources.html', 'field.html', 'impactai.html', 'research.html', 'teaching.html'];

  /* Files fully owned by the generator (may be created or deleted) */
  function generatedPaths(c) {
    const paths = [];
    (c.research.sections || []).forEach((s) => paths.push('papers/' + s.id + '.html'));
    (c.teaching.sections || []).forEach((s) => paths.push('teaching/' + s.id + '.html'));
    (c.pages || []).forEach((p) => paths.push(p.file));
    return paths;
  }

  /* ---------- Everything: map of path -> new file text ---------- */
  // pages = { 'index.html': '<current html>', ... } for REGION_PAGES
  function buildFiles(content, pages) {
    const c = migrate(JSON.parse(JSON.stringify(content)));
    const files = {};
    c.research.sections.forEach((s) => { files['papers/' + s.id + '.html'] = papersFile(c.research.papers, s.id); });
    c.teaching.sections.forEach((s) => { files['teaching/' + s.id + '.html'] = coursesFile(s.items); });
    files['header.html'] = headerFile(c);
    files['index.html'] = replaceRegion(pages['index.html'], 'home', homeRegion(c.home));
    files['resources.html'] = replaceRegion(pages['resources.html'], 'resources', resourcesRegion(c.resources));
    files['field.html'] = replaceRegion(pages['field.html'], 'fieldwork', fieldRegion(c.fieldwork));
    files['impactai.html'] = replaceRegion(pages['impactai.html'], 'impactai', impactRegion(c.impactai));
    files['research.html'] = replaceRegion(pages['research.html'], 'research', researchRegion(c));
    files['teaching.html'] = replaceRegion(pages['teaching.html'], 'teaching', teachingRegion(c));
    c.pages.forEach((p) => { files[p.file] = pageFile(p, c); });
    files['data/content.json'] = JSON.stringify(content, null, 2) + '\n';
    return files;
  }

  const api = {
    DEFAULT_SECTIONS, BUILTIN_PAGES, RESERVED, REGION_PAGES, BLOCKS,
    esc, attr, inline, md, mdBlocks, slugify, migrate, visible,
    paperHTML, papersFile, coursesFile, headerFile, homeRegion, resourcesRegion, fieldRegion,
    impactRegion, researchRegion, teachingRegion, blockHTML, pageFile, replaceRegion,
    generatedPaths, buildFiles,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SiteRender = api;
})(this);
