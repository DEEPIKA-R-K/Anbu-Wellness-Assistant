// Anbu Wellness Assistant - tiny dependency-free server (static files + AI chat + email alert)
const http = require("http"),
  fs = require("fs"),
  path = require("path");
const E = process.env,
  PUB = path.join(__dirname, "public");
const set = (v) => !!v && !/^your[_-]|placeholder/i.test(v);
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
};
const send = (res, code, obj) => {
  res.writeHead(code, { "content-type": "application/json" });
  res.end(JSON.stringify(obj));
};
const readBody = (req) =>
  new Promise((ok) => {
    let b = "";
    req.on("data", (d) => (b += d));
    req.on("end", () => {
      try {
        ok(JSON.parse(b || "{}"));
      } catch {
        ok({});
      }
    });
  });
const system = (lang) =>
  `You are Anbu, a warm, caring wellness companion. Talk ONLY about wellbeing: stress, sleep, mood, breathing, mindfulness, healthy habits, hobbies and career-growth habits. Politely steer off-topic requests back to wellness. Be comforting, lively and never boring: reply in 2-4 short sentences and end with one gentle question or idea. If the user is bored, suggest reading, writing a book, drawing, a hobby, or a skill that helps their career. You are not a doctor. If the user mentions self-harm or suicide, respond with compassion, urge them to call Tele-MANAS 14416 or 112 now and to reach someone they trust. Reply in ${lang === "ta" ? "Tamil" : "English"}.`;

// Word files -> /content.js (optional: falls back to public/content.js if mammoth or Word files are missing)
const CONTENT_DIR = path.join(__dirname, "content");
let wordConv = null;
try {
  wordConv = require("./tools/convert");
} catch (e) {
  console.log("Word reading off (mammoth not installed). Using public/content.js");
}
let cache = { sig: "", js: "" };
async function contentJs() {
  if (!wordConv) return null;
  const sig = wordConv.signature(CONTENT_DIR);
  if (!sig) return null;
  if (sig !== cache.sig) cache = { sig, js: wordConv.toJs(await wordConv.build(CONTENT_DIR, path.join(PUB, "content.js"))) };
  return cache.js;
}

async function chat(b) {
  const voice = b.mode === "voice";
  const model = (voice ? E.VOICE_MODEL : E.CHAT_MODEL) || "gpt-4o-mini"; // separate models per mode via env
  const r = await fetch(
    (E.OPENAI_BASE_URL || "https://api.openai.com/v1") + "/chat/completions",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + E.OPENAI_API_KEY,
      },
      body: JSON.stringify({
        model,
        max_tokens: voice ? 160 : 300,
        messages: [
          { role: "system", content: system(b.lang) },
          ...(b.messages || []).slice(-10),
        ],
      }),
    },
  );
  const j = await r.json();
  if (!r.ok)
    throw new Error((j.error && j.error.message) || "AI request failed");
  return j.choices[0].message.content;
}
async function alertMail(b) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + E.RESEND_API_KEY,
    },
    body: JSON.stringify({
      from: E.ALERT_FROM || "Anbu <onboarding@resend.dev>",
      to: [b.to],
      subject: "Please check in on " + (b.name || "your friend"),
      text: "Anbu Wellness Assistant: someone who listed you as a trusted person may be going through a very hard time. Please call or visit them now. Tele-MANAS (free, 24x7): 14416. Emergency: 112.",
    }),
  });
  return r.ok;
}
http
  .createServer(async (req, res) => {
    try {
      const url = req.url.split("?")[0];
      if (url === "/content.js") {
        try {
          const js = await contentJs();
          if (js) {
            res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
            return res.end(js);
          }
        } catch (e) {
          console.error("Word content error, using public/content.js:", e.message);
        }
      }
      if (url === "/api/status")
        return send(res, 200, {
          ai: set(E.OPENAI_API_KEY),
          email: set(E.RESEND_API_KEY),
        });
      if (req.method === "POST" && url === "/api/chat") {
        if (!set(E.OPENAI_API_KEY))
          return send(res, 503, { error: "API key not set" });
        return send(res, 200, { reply: await chat(await readBody(req)) });
      }
      if (req.method === "POST" && url === "/api/alert") {
        if (!set(E.RESEND_API_KEY))
          return send(res, 503, { error: "email service not set up" });
        const b = await readBody(req);
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.to || ""))
          return send(res, 400, { error: "invalid email" });
        return send(res, 200, { sent: await alertMail(b) });
      }
      const f = path.join(
        PUB,
        url === "/" ? "index.html" : path.normalize(url),
      );
      if (!f.startsWith(PUB)) {
        res.writeHead(403);
        return res.end();
      }
      fs.readFile(f, (e, d) => {
        if (e) {
          res.writeHead(404);
          return res.end("Not found");
        }
        res.writeHead(200, {
          "content-type": MIME[path.extname(f)] || "application/octet-stream",
        });
        res.end(d);
      });
    } catch (e) {
      send(res, 500, { error: e.message });
    }
  })
  .listen(E.PORT || 3000, "0.0.0.0", () =>
    console.log("Anbu Wellness Assistant running on port " + (E.PORT || 3000)),
  );
