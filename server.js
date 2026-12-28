import express from "express";

const app = express();
const PORT = process.env.PORT || 3000;

// FreeLLMAPI speaks the Anthropic Messages API.
// Keep the unified gateway key in Render Environment Variables only.
const API_KEY = process.env.FREELLMAPI_API_KEY || process.env.ANTHROPIC_API_KEY;
const BASE_URL = (process.env.FREELLMAPI_BASE_URL || "https://freellmapi-5snx.onrender.com").replace(/[/]+$/, "");
const MODEL = process.env.FREELLMAPI_MODEL || "haiku";

app.use(express.json({ limit: "1mb" }));
app.use(express.static("public"));

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    keyConfigured: Boolean(API_KEY),
    provider: "FreeLLMAPI",
    model: MODEL
  });
});

app.post("/api/chat", async (req, res) => {
  try {
    if (!API_KEY) {
      return res.status(503).json({
        error: "Gateway key is not configured. Add FREELLMAPI_API_KEY in Render Environment."
      });
    }

    const messages = req.body?.messages;
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: "Send at least one message." });
    }

    const safeMessages = messages.slice(-30).map((m) => ({
      role: m.role === "assistant" ? "assistant" : "user",
      content: String(m.content ?? "").slice(0, 12000)
    }));

    const upstream = await fetch(`${BASE_URL}/v1/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": API_KEY,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2048,
        messages: safeMessages
      })
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: data?.error?.message || data?.message || `FreeLLMAPI returned ${upstream.status}`
      });
    }

    const answer = (data.content || [])
      .filter((item) => item.type === "text")
      .map((item) => item.text)
      .join("\n");

    res.json({ answer, model: data.model || MODEL, usage: data.usage || null });
  } catch (error) {
    res.status(500).json({ error: error.message || "Unexpected server error." });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`AI Workspace listening on ${PORT}; provider=FreeLLMAPI`);
});
