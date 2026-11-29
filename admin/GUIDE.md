# Website editor — guide

Open **https://itssaqib.github.io/admin.html**, make changes, click **Publish to website**.
The site updates in 1–2 minutes (press Ctrl + F5 if you still see the old version).

## First time only: make a GitHub token
1. Open https://github.com/settings/personal-access-tokens/new
2. Name: `Website editor` · Expiration: 1 year
3. Repository access: **Only select repositories** → `itssaqib/itssaqib.github.io`
4. Permissions → Repository permissions → **Contents: Read and write**
5. Generate, copy, paste into the editor's sign-in box.

Keep the token private (like a password). If it leaks, delete it on the same GitHub page and make a new one.

## What you can edit
| Tab | What |
|---|---|
| Home | Affiliations, bio, "Read More" text, link after the bio, photo |
| Research | Intro line and links · **sections** (add, rename, reorder, compact/full, hide, delete) · papers in each section (add, edit, hide, delete, reorder, move to another section, abstract, buttons, upload PDF) |
| Teaching | Intro line · **categories** (add, rename, reorder, hide, delete) · courses in each |
| Resources | Groups (add, rename, reorder, hide, delete) and links |
| Fieldwork | Gallery photos (upload, caption, order, hide, delete) |
| ImpactAI | Tagline, buttons, text, numbers |
| CV | Upload a new CV PDF |
| Pages & menu | Menu names and order, hide pages from the menu, **make new pages**, delete your own pages |

**Hide vs Delete:** *Hide* takes something off the website but keeps it in the editor, so you can *Show* it again later. *Delete* removes it for good.

## Making a new page
1. **Pages & menu → + New page**, type a name, pick one of 20 templates (or *Blank page*).
2. In the page builder, use **+ Add block** to add any of the 24 blocks: heading, text, intro line, image,
   image + text, photo grid, video (YouTube/Vimeo/mp4), PDF viewer, buttons, link list, entries list
   (like Research), timeline (like Teaching), quote, numbers line, two columns, divider, empty space,
   note, questions & answers, table, contact details, people, embed (map/form/slides), custom HTML.
3. Each block has **Edit · Hide · Copy · Delete · ↑ ↓**. Page settings: title, web address, width, alignment,
   show title, footer icons, hide from Google.
4. **Preview page ↗** shows the page before publishing. Then **Publish to website**.

Your original pages (Home, Research …) can be renamed, hidden from the menu and reordered, but not deleted.

Formatting in long text boxes: `*italic*`, `**bold**`, `[link text](https://…)`, empty line = new paragraph.

## Good to know
- Nothing goes live until you click **Publish to website**. **Discard changes** throws away unpublished edits.
- Deleting a photo or paper only removes it from the page; the file stays in the repository.
- Big photos are resized automatically (max 1600 px) so the site stays fast.
- If you also edit files in VS Code, run `git pull` first, because the editor saves straight to GitHub.

## How it works (for later)
- All content lives in `data/content.json`.
- `admin/render.js` turns it into the same HTML the pages already use
  (`header.html`, `papers/*.html`, `teaching/*.html`, new pages like `talks.html`, and the marked parts of
  `index.html`, `research.html`, `teaching.html`, `resources.html`, `field.html`, `impactai.html`
  between `<!-- admin:… -->` comments). Blocks on new pages are styled by `blocks.css`.
- `admin/blocks-ui.js` lists the block types and the 20 templates.
- Don't delete those `<!-- admin:… -->` comments, because the editor needs them.
