// Reads Word (.docx) files from content/books and content/articles and turns them into BOOKS / ARTS data.
// Word format: Heading 1 = title, Heading 2 = one page, normal paragraphs = text.
// Optional lines: [cover: 🌙]  [author: Name, year]  [img: 🌙 | description]  (img goes right under a Heading 2)
const fs = require("fs"),
  path = require("path"),
  mammoth = require("mammoth");

const KINDS = ["books", "articles"];
const list = (dir) =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((f) => f.toLowerCase().endsWith(".docx") && !f.startsWith("~$"))
        .sort()
        .map((f) => path.join(dir, f))
    : [];
const files = (root) => KINDS.map((k) => list(path.join(root, k)));
// changes whenever a Word file is added, removed or saved
const signature = (root) =>
  files(root)
    .flat()
    .map((f) => f + fs.statSync(f).mtimeMs)
    .join("|");

const plain = (s) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .trim();

async function convert(file) {
  const { value: html } = await mammoth.convertToHtml({ path: file });
  const item = { title: path.basename(file, ".docx"), pages: [] };
  let page = null;
  for (const m of html.matchAll(/<(h1|h2|p)[^>]*>([\s\S]*?)<\/\1>/g)) {
    const tag = m[1],
      text = plain(m[2]);
    if (!text) continue;
    const t = text.match(/^\[(cover|author|img)\s*:\s*(.*)\]$/i);
    if (tag === "h1") item.title = text;
    else if (tag === "h2") {
      page = { h: text, p: [] };
      item.pages.push(page);
    } else if (t) {
      const key = t[1].toLowerCase();
      if (key === "img") {
        if (page) {
          const [img, alt] = t[2].split("|").map((s) => s.trim());
          page.img = img;
          page.alt = alt || "";
        }
      } else item[key] = t[2].trim();
    } else if (page) page.p.push(text);
  }
  return item;
}

// content.js that already exists is the fallback for a kind that has no Word files
function fallback(file) {
  try {
    return new Function(fs.readFileSync(file, "utf8") + "\n;return {BOOKS, ARTS};")();
  } catch (e) {
    return { BOOKS: [], ARTS: [] };
  }
}

async function build(root, fallbackFile) {
  const [bf, af] = files(root),
    fb = fallback(fallbackFile);
  return {
    books: bf.length ? await Promise.all(bf.map(convert)) : fb.BOOKS,
    arts: af.length ? await Promise.all(af.map(convert)) : fb.ARTS,
    wordBooks: bf.length,
    wordArts: af.length,
  };
}

const toJs = ({ books, arts }) =>
  "// AUTO-GENERATED from the Word files in content/. Edit the Word files, not this file.\n" +
  `const BOOKS = ${JSON.stringify(books, null, 1)};\n` +
  `const ARTS = ${JSON.stringify(arts, null, 1)};\n`;

const words = (x) =>
  x.pages.reduce((n, p) => n + p.p.join(" ").split(/\s+/).filter(Boolean).length, 0);

module.exports = { signature, build, toJs, words };
