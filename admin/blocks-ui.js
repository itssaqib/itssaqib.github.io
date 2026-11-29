/* =========================================================
   Page builder: the block types you can add to a new page
   (fields shown in the editor) and 20 ready-made templates.
   The HTML for each block is made in admin/render.js.
   ========================================================= */
(function (root) {
  'use strict';

  const ALIGN = [{ value: 'left', label: 'Left' }, { value: 'center', label: 'Centre' }, { value: 'right', label: 'Right' }];
  const SIZE = [{ value: 's', label: 'Small' }, { value: 'm', label: 'Medium' }, { value: 'l', label: 'Large / full width' }];
  const TEXT_HINT = 'Formatting: *italic*, **bold**, [link text](https://…). Empty line = new paragraph. Lines starting with "- " = bullet list.';
  const first = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n || 70);
  const count = (a, word) => (a || []).length + ' ' + word + ((a || []).length === 1 ? '' : 's');

  const TYPES = [
    { type: 'heading', name: 'Heading', desc: 'Section title with a thin line under it',
      defaults: { text: 'New section', level: 'h2', line: true, align: 'left', anchor: '' },
      fields: [
        { key: 'text', label: 'Heading text', required: true },
        { row: [
          { key: 'level', label: 'Size', type: 'select', options: [{ value: 'h2', label: 'Large' }, { value: 'h3', label: 'Small' }] },
          { key: 'align', label: 'Alignment', type: 'select', options: ALIGN.slice(0, 2) },
        ] },
        { key: 'line', label: 'Show line under the heading', type: 'checkbox' },
      ],
      summary: (b) => b.text },

    { type: 'text', name: 'Text', desc: 'Paragraphs, bullet lists, links',
      defaults: { text: 'Write your text here.', align: 'left', justify: false },
      fields: [
        { key: 'text', label: 'Text', type: 'textarea', tall: true, hint: TEXT_HINT, required: true },
        { row: [{ key: 'align', label: 'Alignment', type: 'select', options: ALIGN.slice(0, 2) }] },
        { key: 'justify', label: 'Justify (straight right edge, like the home page bio)', type: 'checkbox' },
      ],
      summary: (b) => first(b.text) },

    { type: 'lead', name: 'Intro line', desc: 'One larger sentence to open a page',
      defaults: { text: 'A short sentence that introduces this page.', align: 'center' },
      fields: [
        { key: 'text', label: 'Intro text', type: 'textarea', required: true, hint: 'Formatting: *italic*, **bold**, [link](https://…)' },
        { row: [{ key: 'align', label: 'Alignment', type: 'select', options: ALIGN.slice(0, 2) }] },
      ],
      summary: (b) => first(b.text) },

    { type: 'image', name: 'Image', desc: 'One photo with an optional caption',
      defaults: { src: '', caption: '', alt: '', size: 'm', align: 'center', bw: false, link: '' },
      fields: [
        { key: 'src', label: 'Image', type: 'image', required: true },
        { key: 'caption', label: 'Caption', placeholder: 'Optional' },
        { row: [
          { key: 'size', label: 'Size', type: 'select', options: SIZE },
          { key: 'align', label: 'Position', type: 'select', options: ALIGN },
        ] },
        { key: 'link', label: 'Link when clicked', type: 'url', placeholder: 'Optional' },
        { key: 'alt', label: 'Image description (for screen readers / Google)', placeholder: 'Optional' },
        { key: 'bw', label: 'Black & white, colour on hover (like your home photo)', type: 'checkbox' },
      ],
      summary: (b) => b.caption || 'Image', thumb: (b) => b.src },

    { type: 'imageText', name: 'Image + text', desc: 'Photo on one side, text on the other',
      defaults: { src: '', side: 'left', title: '', text: 'Describe the project here.', caption: '', bw: false },
      fields: [
        { key: 'src', label: 'Image', type: 'image' },
        { row: [
          { key: 'side', label: 'Image side', type: 'select', options: ALIGN.filter((a) => a.value !== 'center') },
          { key: 'caption', label: 'Image caption', placeholder: 'Optional' },
        ] },
        { key: 'title', label: 'Title', placeholder: 'Optional' },
        { key: 'text', label: 'Text', type: 'textarea', tall: true, hint: TEXT_HINT },
        { key: 'bw', label: 'Black & white image, colour on hover', type: 'checkbox' },
      ],
      summary: (b) => b.title || first(b.text), thumb: (b) => b.src },

    { type: 'gallery', name: 'Photo grid', desc: 'Several photos in a grid',
      defaults: { columns: '3', bw: false, images: [] },
      fields: [
        { row: [{ key: 'columns', label: 'Photos per row', type: 'select', options: [{ value: '2', label: '2' }, { value: '3', label: '3' }, { value: '4', label: '4' }] }] },
        { key: 'bw', label: 'Black & white, colour on hover', type: 'checkbox' },
        { key: 'images', label: 'Photos', type: 'repeater', addLabel: 'Add photo', newRow: () => ({ src: '', caption: '' }),
          fields: [{ key: 'src', label: 'Photo', type: 'image' }, { key: 'caption', label: 'Caption', placeholder: 'Optional' }] },
      ],
      summary: (b) => count(b.images, 'photo') },

    { type: 'video', name: 'Video', desc: 'YouTube, Vimeo or .mp4 link',
      defaults: { url: '', caption: '' },
      fields: [
        { key: 'url', label: 'Video link', type: 'url', required: true, placeholder: 'https://www.youtube.com/watch?v=…' },
        { key: 'caption', label: 'Caption', placeholder: 'Optional' },
      ],
      summary: (b) => b.caption || b.url },

    { type: 'pdf', name: 'PDF viewer', desc: 'Show a PDF in the page (like your CV)',
      defaults: { url: '', title: '', linkText: 'Open PDF in a new tab' },
      fields: [
        { key: 'url', label: 'PDF', type: 'url', required: true, upload: { folder: 'files', label: 'Upload PDF…' } },
        { row: [
          { key: 'title', label: 'Title', placeholder: 'e.g. Policy brief' },
          { key: 'linkText', label: 'Link text under the PDF' },
        ] },
      ],
      summary: (b) => b.title || b.url },

    { type: 'buttons', name: 'Buttons', desc: 'Round buttons like "Paper" / "Slides"',
      defaults: { align: 'left', items: [{ label: 'Button', url: '' }] },
      fields: [
        { row: [{ key: 'align', label: 'Position', type: 'select', options: ALIGN }] },
        { key: 'items', label: 'Buttons', type: 'repeater', addLabel: 'Add button', newRow: () => ({ label: '', url: '' }),
          fields: [{ key: 'label', label: 'Text' }, { key: 'url', label: 'Link or PDF', type: 'url', upload: { folder: 'files' } }] },
      ],
      summary: (b) => (b.items || []).map((x) => x.label).join(' · ') },

    { type: 'links', name: 'Link list', desc: 'List of links, like the Resources page',
      defaults: { items: [] },
      fields: [
        { key: 'items', label: 'Links', type: 'repeater', addLabel: 'Add link', newRow: () => ({ title: '', by: '', url: '' }),
          fields: [{ key: 'title', label: 'Title' }, { key: 'by', label: 'By', placeholder: 'Optional' }, { key: 'url', label: 'Link', type: 'url', upload: { folder: 'files' } }] },
      ],
      summary: (b) => count(b.items, 'link') },

    { type: 'items', name: 'Entries list', desc: 'Titles with details & buttons, like the Research page',
      defaults: { compact: false, toggleLabel: 'Details', items: [] },
      fields: [
        { row: [
          { key: 'toggleLabel', label: 'Name of the open/close button', placeholder: 'Details / Abstract / Summary' },
        ] },
        { key: 'compact', label: 'Compact (titles only, no lines between)', type: 'checkbox' },
        { key: 'items', label: 'Entries', type: 'repeater', addLabel: 'Add entry', newRow: () => ({ title: '', meta: '', meta2: '', meta2Url: '', italic: false, details: '', links: [] }),
          fields: [
            { key: 'title', label: 'Title' },
            { key: 'meta', label: 'Small grey line', placeholder: 'e.g. with A. Author · 2026' },
            { key: 'meta2', label: 'Bold name after it', placeholder: 'e.g. journal, event, outlet' },
            { key: 'meta2Url', label: 'Link for that name', type: 'url' },
            { key: 'details', label: 'Hidden details (shown with the button)', type: 'textarea' },
            { key: 'links', label: 'Buttons', type: 'repeater', addLabel: 'Add button', newRow: () => ({ label: '', url: '' }),
              fields: [{ key: 'label', label: 'Text' }, { key: 'url', label: 'Link or PDF', type: 'url', upload: { folder: 'files' } }] },
          ] },
      ],
      summary: (b) => count(b.items, 'entry').replace('entrys', 'entries') },

    { type: 'timeline', name: 'Timeline', desc: 'Dated list with dots, like the Teaching page',
      defaults: { items: [] },
      fields: [
        { key: 'items', label: 'Entries (newest first)', type: 'repeater', addLabel: 'Add entry', newRow: () => ({ date: '', title: '', sub: '', url: '' }),
          fields: [{ key: 'date', label: 'Date' }, { key: 'title', label: 'Title' }, { key: 'sub', label: 'Line under it', placeholder: 'Optional' }, { key: 'url', label: 'Link', type: 'url', placeholder: 'Optional' }] },
      ],
      summary: (b) => count(b.items, 'entry').replace('entrys', 'entries') },

    { type: 'quote', name: 'Quote', desc: 'Centred quotation with author',
      defaults: { text: 'Quote text.', author: '' },
      fields: [
        { key: 'text', label: 'Quote', type: 'textarea', required: true },
        { key: 'author', label: 'Author / source', placeholder: 'Optional' },
      ],
      summary: (b) => first(b.text) },

    { type: 'stats', name: 'Numbers line', desc: 'Like "7,700+ RCTs | 150+ Countries"',
      defaults: { items: [{ value: '10+', label: 'Things' }] },
      fields: [
        { key: 'items', label: 'Numbers', type: 'repeater', addLabel: 'Add number', newRow: () => ({ value: '', label: '' }),
          fields: [{ key: 'value', label: 'Number' }, { key: 'label', label: 'Label' }] },
      ],
      summary: (b) => (b.items || []).map((x) => x.value + ' ' + x.label).join(' | ') },

    { type: 'columns', name: 'Two columns', desc: 'Two text columns side by side',
      defaults: { leftTitle: '', left: 'Left column.', rightTitle: '', right: 'Right column.' },
      fields: [
        { row: [{ key: 'leftTitle', label: 'Left title', placeholder: 'Optional' }, { key: 'rightTitle', label: 'Right title', placeholder: 'Optional' }] },
        { row: [{ key: 'left', label: 'Left text', type: 'textarea', hint: TEXT_HINT }, { key: 'right', label: 'Right text', type: 'textarea' }] },
      ],
      summary: (b) => first((b.leftTitle || b.left) + ' | ' + (b.rightTitle || b.right)) },

    { type: 'divider', name: 'Divider line', desc: 'Thin line between parts',
      defaults: { style: 'full' },
      fields: [{ row: [{ key: 'style', label: 'Style', type: 'select', options: [{ value: 'full', label: 'Full width' }, { value: 'short', label: 'Short, centred' }] }] }],
      summary: (b) => (b.style === 'short' ? 'Short line' : 'Full line') },

    { type: 'spacer', name: 'Empty space', desc: 'Extra space between blocks',
      defaults: { size: 'm' },
      fields: [{ row: [{ key: 'size', label: 'Height', type: 'select', options: SIZE }] }],
      summary: (b) => ({ s: 'Small', m: 'Medium', l: 'Large' }[b.size] || '') + ' space' },

    { type: 'note', name: 'Note / announcement', desc: 'Short note with a small coloured label',
      defaults: { label: 'Update', text: 'Something new to announce.' },
      fields: [
        { key: 'label', label: 'Small label', placeholder: 'e.g. News, Update, Call for papers' },
        { key: 'text', label: 'Text', type: 'textarea', required: true, hint: TEXT_HINT },
      ],
      summary: (b) => (b.label ? b.label + ': ' : '') + first(b.text) },

    { type: 'faq', name: 'Questions & answers', desc: 'Click a question to open the answer',
      defaults: { items: [] },
      fields: [
        { key: 'items', label: 'Questions', type: 'repeater', addLabel: 'Add question', newRow: () => ({ q: '', a: '' }),
          fields: [{ key: 'q', label: 'Question' }, { key: 'a', label: 'Answer', type: 'textarea' }] },
      ],
      summary: (b) => count(b.items, 'question') },

    { type: 'table', name: 'Table', desc: 'Simple table; separate cells with |',
      defaults: { rows: 'Year | Title | Place\n2026 | Example | Seoul', header: true, caption: '' },
      fields: [
        { key: 'rows', label: 'Rows (one per line, cells separated by | )', type: 'textarea', tall: true, required: true },
        { key: 'header', label: 'First row is the header', type: 'checkbox' },
        { key: 'caption', label: 'Caption', placeholder: 'Optional' },
      ],
      summary: (b) => String(b.rows || '').split('\n').filter(Boolean).length + ' rows' },

    { type: 'contact', name: 'Contact details', desc: 'Email, phone and address',
      defaults: { email: '', phone: '', address: '', extraLabel: '', extra: '' },
      fields: [
        { row: [{ key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' }] },
        { key: 'address', label: 'Address', type: 'textarea' },
        { row: [{ key: 'extraLabel', label: 'Extra line label', placeholder: 'e.g. Office hours' }, { key: 'extra', label: 'Extra line text' }] },
      ],
      summary: (b) => [b.email, b.phone].filter(Boolean).join(' · ') || 'Contact' },

    { type: 'people', name: 'People', desc: 'Round photos with names (co-authors, students, team)',
      defaults: { items: [] },
      fields: [
        { key: 'items', label: 'People', type: 'repeater', addLabel: 'Add person', newRow: () => ({ photo: '', name: '', role: '', url: '' }),
          fields: [{ key: 'photo', label: 'Photo', type: 'image' }, { key: 'name', label: 'Name' }, { key: 'role', label: 'Role', placeholder: 'Optional' }, { key: 'url', label: 'Link', type: 'url', placeholder: 'Optional' }] },
      ],
      summary: (b) => count(b.items, 'person').replace('persons', 'people') },

    { type: 'embed', name: 'Embed (map, form, slides)', desc: 'Show another web page inside yours',
      defaults: { url: '', title: '', height: 'm' },
      fields: [
        { key: 'url', label: 'Embed link', type: 'url', required: true, hint: 'Use the "embed" link the other site gives you (Google Maps, Google Forms, Slides…).' },
        { row: [{ key: 'title', label: 'Title', placeholder: 'Optional' }, { key: 'height', label: 'Height', type: 'select', options: SIZE }] },
      ],
      summary: (b) => b.title || b.url },

    { type: 'html', name: 'Custom HTML (advanced)', desc: 'Paste your own HTML code',
      defaults: { code: '' },
      fields: [{ key: 'code', label: 'HTML code', type: 'textarea', tall: true, hint: 'Only for advanced use. This is put into the page exactly as written.' }],
      summary: (b) => first(b.code) },
  ];

  const byType = {};
  TYPES.forEach((t) => { byType[t.type] = t; });

  const B = (type, extra) => Object.assign(JSON.parse(JSON.stringify(byType[type].defaults)), { type }, extra || {});
  const P = (title, meta, details) => ({ title, meta: meta || '', meta2: '', meta2Url: '', italic: false, details: details || '', links: [] });

  /* 20 ready-made page templates (start points — every block can be changed) */
  const TEMPLATES = [
    { id: 'blank', name: 'Blank page', desc: 'Start empty and add your own blocks', page: { width: 'normal', align: 'left', showTitle: false }, blocks: [] },
    { id: 'text', name: 'Simple text page', desc: 'Intro line and a few paragraphs', page: { width: 'narrow' },
      blocks: [B('lead'), B('heading', { text: 'About' }), B('text')] },
    { id: 'projects', name: 'Projects', desc: 'Projects with image and description', page: { width: 'normal' },
      blocks: [B('lead', { text: 'Selected projects I have worked on.' }), B('imageText', { title: 'Project one', text: 'What the project is about, your role, and what came out of it.' }), B('divider'), B('imageText', { side: 'right', title: 'Project two', text: 'What the project is about, your role, and what came out of it.' })] },
    { id: 'talks', name: 'Talks & presentations', desc: 'Dated list of talks', page: { width: 'normal' },
      blocks: [B('heading', { text: 'Invited talks' }), B('timeline', { items: [{ date: '2026', title: 'Talk title', sub: 'Conference / University — City', url: '' }] }), B('heading', { text: 'Conference presentations' }), B('timeline', { items: [{ date: '2025', title: 'Paper title', sub: 'Conference — City', url: '' }] })] },
    { id: 'news', name: 'News & updates', desc: 'Short announcements, newest first', page: { width: 'narrow' },
      blocks: [B('note', { label: 'November 2026', text: 'A short update.' }), B('note', { label: 'October 2026', text: 'Another update.' })] },
    { id: 'media', name: 'Media coverage', desc: 'Press, interviews, op-eds', page: { width: 'normal' },
      blocks: [B('heading', { text: 'Op-eds & articles' }), B('links', { items: [{ title: 'Article title', by: 'Newspaper', url: 'https://' }] }), B('heading', { text: 'Interviews' }), B('video')] },
    { id: 'briefs', name: 'Policy briefs & reports', desc: 'Entries with summaries and PDFs', page: { width: 'normal' },
      blocks: [B('lead', { text: 'Policy briefs and reports.' }), B('items', { toggleLabel: 'Summary', items: [P('Brief title', '2026', 'One-paragraph summary.')] })] },
    { id: 'data', name: 'Data & code', desc: 'Datasets and replication files', page: { width: 'normal' },
      blocks: [B('text', { text: 'Data and code from my papers. Please cite the paper if you use them.' }), B('items', { toggleLabel: 'Description', items: [P('Dataset name', 'Used in: Paper title', 'What is in the data and how it was collected.')] })] },
    { id: 'awards', name: 'Awards & grants', desc: 'Dated list of awards', page: { width: 'narrow' },
      blocks: [B('heading', { text: 'Awards & grants' }), B('timeline', { items: [{ date: '2026', title: 'Award name', sub: 'Organisation', url: '' }] })] },
    { id: 'students', name: 'Students & supervision', desc: 'People with photos and roles', page: { width: 'normal' },
      blocks: [B('heading', { text: 'Current students' }), B('people'), B('heading', { text: 'Former students' }), B('links')] },
    { id: 'gallery', name: 'Photo gallery', desc: 'Grid of photos with captions', page: { width: 'wide' },
      blocks: [B('lead', { text: 'Photos.' }), B('gallery')] },
    { id: 'videos', name: 'Videos', desc: 'One or more videos', page: { width: 'normal' },
      blocks: [B('heading', { text: 'Videos' }), B('video'), B('video')] },
    { id: 'book', name: 'Book / report', desc: 'Cover image, description and buttons', page: { width: 'normal' },
      blocks: [B('imageText', { title: 'Book title', text: 'Short description of the book or report.' }), B('buttons', { items: [{ label: 'Read', url: '' }, { label: 'Buy', url: '' }] }), B('quote', { text: 'What a reviewer said about it.', author: 'Reviewer, Outlet' })] },
    { id: 'event', name: 'Event / workshop', desc: 'Programme, venue and registration', page: { width: 'normal', showTitle: true },
      blocks: [B('lead', { text: 'Date · Venue' }), B('text', { text: 'About the event.' }), B('heading', { text: 'Programme' }), B('table', { rows: 'Time | Session | Speaker\n09:00 | Opening | Name' }), B('buttons', { align: 'center', items: [{ label: 'Register', url: '' }] })] },
    { id: 'contact', name: 'Contact', desc: 'Contact details and a map', page: { width: 'narrow' },
      blocks: [B('heading', { text: 'Contact' }), B('contact', { email: 'saqibhussain@kdis.ac.kr' }), B('embed', { title: 'Map' })] },
    { id: 'faq', name: 'FAQ', desc: 'Questions and answers', page: { width: 'narrow' },
      blocks: [B('heading', { text: 'Frequently asked questions' }), B('faq', { items: [{ q: 'Question?', a: 'Answer.' }] })] },
    { id: 'project', name: 'Single project page', desc: 'One project in detail with numbers', page: { width: 'normal', showTitle: true },
      blocks: [B('lead'), B('image', { size: 'l' }), B('stats', { items: [{ value: '45,347', label: 'records' }, { value: '36', label: 'districts' }] }), B('columns', { leftTitle: 'Question', rightTitle: 'Approach' }), B('buttons', { items: [{ label: 'Paper', url: '' }] })] },
    { id: 'timeline', name: 'CV-style timeline', desc: 'Education and positions on a timeline', page: { width: 'narrow' },
      blocks: [B('heading', { text: 'Positions' }), B('timeline'), B('heading', { text: 'Education' }), B('timeline')] },
    { id: 'links', name: 'Links collection', desc: 'Grouped list of useful links', page: { width: 'normal' },
      blocks: [B('heading', { text: 'Group one' }), B('links'), B('heading', { text: 'Group two' }), B('links')] },
    { id: 'article', name: 'Blog post / article', desc: 'Long text with a picture and quote', page: { width: 'narrow', showTitle: true },
      blocks: [B('lead', { text: 'One-sentence summary of the post.', align: 'center' }), B('image', { size: 'l' }), B('text', { text: 'Write your article here.', justify: true }), B('quote'), B('text', { text: 'More text.', justify: true })] },
  ];

  root.PageBuilder = { TYPES, byType, TEMPLATES, newBlock: B };
})(this);
