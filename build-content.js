// Optional: writes public/content.js from the Word files (so GitHub has a ready copy).
// Run: node tools/build-content.js
const fs = require("fs"),
  path = require("path"),
  c = require("./convert");
const ROOT = path.join(__dirname, ".."),
  IN = path.join(ROOT, "content"),
  OUT = path.join(ROOT, "public", "content.js");

(async () => {
  if (!c.signature(IN)) return console.log("No .docx files found in content/books or content/articles. Nothing changed.");
  const d = await c.build(IN, OUT);
  fs.writeFileSync(OUT, c.toJs(d));
  console.log(`Books (${d.wordBooks ? "from Word" : "kept from content.js"}):`);
  d.books.forEach((b) => console.log(`  ${b.title}: ${b.pages.length} pages, ${c.words(b)} words`));
  console.log(`Articles (${d.wordArts ? "from Word" : "kept from content.js"}):`);
  d.arts.forEach((a) => console.log(`  ${a.title}: ${a.pages.length} pages, ${c.words(a)} words`));
})();
