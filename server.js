import express from "express";
import multer from "multer";
import pdf from "pdf-parse";

const app = express();
const PORT = process.env.PORT || 3000;

// FreeLLMAPI speaks the Anthropic Messages API.
// Keep the unified gateway key in Render Environment Variables only.
const API_KEY = process.env.FREELLMAPI_API_KEY || process.env.ANTHROPIC_API_KEY;
const BASE_URL = (process.env.FREELLMAPI_BASE_URL || "https://freellmapi-5snx.onrender.com").replace(/[/]+$/, "");
const MODEL = process.env.FREELLMAPI_MODEL || "haiku";
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

app.use(express.json({ limit: "12mb" }));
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


app.post("/api/analyze-file", upload.single("file"), async (req, res) => {
  try {
    if (!API_KEY) return res.status(503).json({ error: "Gateway key is not configured." });
    if (!req.file) return res.status(400).json({ error: "Choose a PDF or text file first." });
    const name = req.file.originalname || "uploaded-file";
    const ext = name.toLowerCase().split(".").pop();
    let extracted = "";
    if (ext === "pdf" || req.file.mimetype === "application/pdf") {
      const parsed = await pdf(req.file.buffer);
      extracted = parsed.text || "";
    } else if (["txt", "md", "csv"].includes(ext) || req.file.mimetype.startsWith("text/")) {
      extracted = req.file.buffer.toString("utf8");
    } else {
      return res.status(415).json({ error: "Supported files: PDF, TXT, MD, CSV." });
    }
    extracted = extracted.trim().slice(0, 50000);
    if (!extracted) return res.status(422).json({ error: "No readable text found. Scanned/image-only PDFs are not supported yet." });
    const question = String(req.body?.prompt || "Summarize this document and list its key points.");
    const upstream = await fetch(`${BASE_URL}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL, max_tokens: 2048,
        messages: [{ role: "user", content: `Analyze the following uploaded document: ${name}\n\nUser request: ${question}\n\nDOCUMENT TEXT:\n${extracted}` }]
      })
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) return res.status(upstream.status).json({ error: data?.error?.message || data?.message || `FreeLLMAPI returned ${upstream.status}` });
    const answer = (data.content || []).filter(item => item.type === "text").map(item => item.text).join("\n");
    res.json({ answer, filename: name, model: data.model || MODEL });
  } catch (error) {
    res.status(500).json({ error: error.message || "Could not analyze this file." });
  }
});


app.post("/api/analyze-media", async (req, res) => {
  try {
    if (!API_KEY) return res.status(503).json({ error: "Gateway key is not configured." });
    const { filename, prompt, frames } = req.body || {};
    if (!Array.isArray(frames) || frames.length < 1 || frames.length > 6) {
      return res.status(400).json({ error: "Please upload an image or a video with extracted frames." });
    }
    const content = [];
    for (const frame of frames) {
      const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(String(frame));
      if (!match) return res.status(400).json({ error: "Invalid image frame format." });
      content.push({ type: "image", source: { type: "base64", media_type: match[1], data: match[2] } });
    }
    content.push({ type: "text", text: `Analyze this uploaded ${frames.length > 1 ? "video (sampled frames)" : "image"}: ${String(filename || "media").slice(0, 160)}\nUser request: ${String(prompt || "Describe what is shown in detail.").slice(0, 2000)}\nFor video, describe the visible sequence and note that only selected frames were analyzed.` });
    const upstream = await fetch(`${BASE_URL}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: 2048, messages: [{ role: "user", content }] })
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) return res.status(upstream.status).json({ error: data?.error?.message || data?.message || `FreeLLMAPI returned ${upstream.status}` });
    const answer = (data.content || []).filter(item => item.type === "text").map(item => item.text).join("\n");
    res.json({ answer, filename, model: data.model || MODEL });
  } catch (error) {
    res.status(500).json({ error: error.message || "Could not analyze this media." });
  }
});


// Turn a user's natural-language 3D/video request into a structured scene plan.
app.post("/api/3d-plan", async (req, res) => {
  try {
    if (!API_KEY) return res.status(503).json({ error: "Gateway key is not configured." });
    const topic = String(req.body?.topic || "").trim().slice(0, 3000);
    if (!topic) return res.status(400).json({ error: "Enter a topic for the 3D scene." });
    const upstream = await fetch(`${BASE_URL}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 2400,
        messages: [{ role: "user", content:
          `You are a 3D explainer scene designer. Build a real scene plan for this exact user request: ${topic}.

Return ONLY one valid JSON object. Required keys: title (string), topicType (one category string), visualStyle (string), scenes (array), voiceover (string), aspectRatio ("9:16").
Include 5 concrete scenes. Every scene must contain: name (specific title), durationSeconds (number), environment (specific place), objects (array of actual 3D objects), characters (array), action (visible movement/action), camera (shot/movement), onScreenText (short caption).
Do NOT print a schema, instructions, placeholder values, ellipses, or the words "topicType|". Fill every field with real content.
Make the scenes visually distinct and directly relevant to the requested topic. For an airport request, show terminal exterior/interior, check-in and passengers, aircraft taxiing, runway takeoff, and aerial airport view. Do not substitute a city/metro. Keep assets feasible for a browser-based 3D prototype. If Telugu is requested, write voiceover and onScreenText in Telugu.`
        }]
      })
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) return res.status(upstream.status).json({ error: data?.error?.message || data?.message || `FreeLLMAPI returned ${upstream.status}` });
    const raw = (data.content || []).filter(item => item.type === "text").map(item => item.text).join("\n").trim();
    const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
    let plan;
    const candidates = [cleaned];
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace >= 0 && lastBrace > firstBrace) candidates.push(cleaned.slice(firstBrace, lastBrace + 1));
    for (const candidate of candidates) {
      try { plan = JSON.parse(candidate); break; } catch {}
    }
    const hasPlaceholders = value => {
      if (typeof value === "string") return value.includes("...") || /^\s*(your |insert |topicType\s*\|)/i.test(value);
      if (Array.isArray(value)) return value.some(hasPlaceholders);
      if (value && typeof value === "object") return Object.values(value).some(hasPlaceholders);
      return false;
    };
    if (!plan || !Array.isArray(plan.scenes) || !plan.scenes.length || hasPlaceholders(plan) || plan.scenes.some(scene => !scene.name || !scene.environment || !scene.action || !scene.camera)) {
      const repairPrompt = "Create a complete, specific 5-scene 3D explainer plan for this exact topic: " + topic + ". Return ONLY valid JSON with keys title, topicType, visualStyle, scenes, voiceover, aspectRatio. Each scene needs a real name, durationSeconds number, environment, objects array, characters array, action, camera, onScreenText. Use concrete details, NEVER placeholders, NEVER ellipses, NEVER repeat the schema. Every scene must match the requested topic. For Bhogapuram Airport use airport-specific terminal, runway, aircraft, passengers, control tower and access roads, not generic city scenes. aspectRatio must be 9:16.";
      const repair = await fetch(`${BASE_URL}/v1/messages`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
        body: JSON.stringify({ model: MODEL, max_tokens: 3000, messages: [{ role: "user", content: repairPrompt }] })
      });
      const repairedData = await repair.json().catch(() => ({}));
      const repairedRaw = (repairedData.content || []).filter(item => item.type === "text").map(item => item.text).join("\n").trim();
      const repairedClean = repairedRaw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
      const x = repairedClean.indexOf("{"), y = repairedClean.lastIndexOf("}");
      for (const candidate of [repairedClean, x >= 0 && y > x ? repairedClean.slice(x, y + 1) : ""]) { try { plan = JSON.parse(candidate); break; } catch {} }
    }
    if (!plan || !Array.isArray(plan.scenes) || !plan.scenes.length || hasPlaceholders(plan) || plan.scenes.some(scene => !scene.name || !scene.environment || !scene.action || !scene.camera)) {
      return res.status(502).json({ error: "AI returned a template instead of real scene details. Please try again." });
    }
    res.json({ plan, model: data.model || MODEL });
  } catch (error) {
    res.status(500).json({ error: error.message || "Could not create a 3D scene plan." });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`AI Workspace listening on ${PORT}; provider=FreeLLMAPI`);
});
