import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";

const app = express();

// --- Sicherheit & Limits ---
app.use(helmet());
app.use(express.json({ limit: "1mb" }));

// CORS nur für erlaubte Origins
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map(s => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, cb) {
      if (!origin) return cb(null, true); // z.B. curl/Postman
      if (allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        return cb(null, true);
      }
      return cb(new Error("Not allowed by CORS"));
    }
  })
);

// Rate Limiting (z.B. max 60 Requests/Minute pro IP)
app.use(
  "/api/",
  rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false
  })
);

// Healthcheck
app.get("/health", (req, res) => res.send("ok"));

// ---- API: SHAPES Chat ----
app.post("/api/shapes-chat", async (req, res) => {
  try {
    console.log("Incoming body:", req.body);
    console.log("Model used:", req.body.model || `shapesinc/${process.env.SHAPE_USERNAME || ""}`);
    console.log("Key present?", !!process.env.SHAPES_API_KEY);
    const { message, model, sender } = req.body || {};
    if (!message) return res.status(400).json({ error: "message required" });

    const upstream = await fetch("https://api.shapes.inc/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.SHAPES_API_KEY}`,
        "Content-Type": "application/json",
        ...(sender ? { "X-User-Id": String(sender) } : {})
      },
      body: JSON.stringify({
        model: model || `shapesinc/${process.env.SHAPE_USERNAME || ""}`,
        messages: [{ role: "user", content: message }]
      })
    });

    const data = await upstream.json();
    res.status(upstream.status).json(data); // Status & Payload durchreichen
  } catch (err) {
    console.error("SHAPES error:", err);
    res.status(500).json({ error: "Upstream error" });
  }
});

// ---- API: News ----
app.get("/api/news", async (req, res) => {
  try {
    
    const q = req.query.q || "general";
    const lang = req.query.lang || "en";

    const url = new URL("https://newsapi.org/v2/everything");
    url.searchParams.set("q", q);
    url.searchParams.set("language", lang);
    url.searchParams.set("sortBy", "publishedAt");
    url.searchParams.set("apiKey", process.env.NEWSAPI_KEY);

    const upstream = await fetch(url.toString());
    const data = await upstream.json();

    if (data.articles) {
      data.articles = data.articles.filter(
        a => a?.title && a.title !== "[Removed]" && a?.url && a?.source
      );
    }

    // Optional: Caching-Hinweis (Client darf zwischenspeichern)
    res.set("Cache-Control", "public, max-age=60");
    res.status(upstream.status).json(data);
  } catch (err) {
    console.error("NEWS error:", err);
    res.status(500).json({ error: "Upstream error" });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`API listening on :${PORT}`));
