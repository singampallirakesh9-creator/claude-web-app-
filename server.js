import express from "express";
import multer from "multer";
import pdf from "pdf-parse";
import mammoth from "mammoth";
import xlsx from "xlsx";
import { OAuth2Client } from "google-auth-library";
import { createHmac, timingSafeEqual } from "node:crypto";

const app = express();
const PORT = process.env.PORT || 3000;

// FreeLLMAPI speaks the Anthropic Messages API.
// Keep the unified gateway key in Render Environment Variables only.
const API_KEY = process.env.FREELLMAPI_API_KEY || process.env.ANTHROPIC_API_KEY;
const BASE_URL = (process.env.FREELLMAPI_BASE_URL || "https://freellmapi-5snx.onrender.com").replace(/[/]+$/, "");
const MODEL = process.env.FREELLMAPI_MODEL || "auto";
const UPSTREAM_TIMEOUT_MS = 90000;
const UPSTREAM_RETRIES = 3; // four total attempts

// Retry temporary gateway/network failures. Do not retry ordinary 4xx errors.
async function fetchFreeLLMAPI(url, options) {
  let lastError;
  for (let attempt = 0; attempt <= UPSTREAM_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    try {
      const response = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timeout);
      if (![429, 500, 502, 503, 504].includes(response.status) || attempt === UPSTREAM_RETRIES) return response;
      const retryAfter = Number(response.headers.get("retry-after"));
      await response.body?.cancel().catch(() => {});
      const delay = Number.isFinite(retryAfter) && retryAfter > 0
        ? Math.min(retryAfter * 1000, 15000)
        : Math.min(2000 * (2 ** attempt), 12000);
      await new Promise(resolve => setTimeout(resolve, delay));
    } catch (error) {
      clearTimeout(timeout);
      lastError = error;
      if (attempt === UPSTREAM_RETRIES) break;
      await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1)));
    }
  }
  throw new Error(lastError?.name === "AbortError"
    ? "FreeLLMAPI timed out after retries. Its service may be sleeping or unavailable."
    : (lastError?.message || "FreeLLMAPI is temporarily unavailable after retries."));
}
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024 } });

app.set("trust proxy", 1);

// Basic public-workspace protection: security headers + per-IP API quotas.
// This in-memory limiter resets on service restart/redeploy; it is not a substitute
// for account login or a persistent billing/usage system.
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

const apiBuckets = new Map();
const API_WINDOW_MS = 10 * 60 * 1000;
const API_MAX_REQUESTS = 30;
app.use("/api", (req, res, next) => {
  const now = Date.now();
  const ip = String(req.ip || req.socket.remoteAddress || "unknown").slice(0, 100);
  let bucket = apiBuckets.get(ip);
  if (!bucket || now - bucket.startedAt >= API_WINDOW_MS) {
    bucket = { startedAt: now, count: 0 };
    apiBuckets.set(ip, bucket);
  }
  bucket.count += 1;
  res.setHeader("X-RateLimit-Limit", String(API_MAX_REQUESTS));
  res.setHeader("X-RateLimit-Remaining", String(Math.max(0, API_MAX_REQUESTS - bucket.count)));
  if (bucket.count > API_MAX_REQUESTS) {
    const retrySeconds = Math.max(1, Math.ceil((bucket.startedAt + API_WINDOW_MS - now) / 1000));
    res.setHeader("Retry-After", String(retrySeconds));
    return res.status(429).json({ error: "Too many requests from this network. Please wait a few minutes and try again." });
  }
  // Keep the map bounded and discard expired client entries.
  if (apiBuckets.size > 5000) {
    for (const [key, value] of apiBuckets) {
      if (now - value.startedAt >= API_WINDOW_MS) apiBuckets.delete(key);
    }
  }
  next();
});

app.use(express.json({ limit: "12mb" }));

// Google sign-in: Google Identity Services ID token verified server-side.
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const SESSION_SECRET = process.env.SESSION_SECRET || "";
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);
const SESSION_COOKIE = "aiw_session";
const sign = value => createHmac("sha256", SESSION_SECRET).update(value).digest("base64url");
function readSession(req) {
  try {
    const raw = String(req.headers.cookie || "").split(";").map(v => v.trim()).find(v => v.startsWith(SESSION_COOKIE + "="))?.slice(SESSION_COOKIE.length + 1);
    if (!raw || !SESSION_SECRET) return null;
    const [payload, signature] = raw.split(".");
    if (!payload || !signature) return null;
    const expected = sign(payload);
    const a = Buffer.from(signature), b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!session.exp || session.exp < Date.now()) return null;
    return session;
  } catch { return null; }
}
const cookieOptions = "Path=/; HttpOnly; Secure; SameSite=Lax";
app.get("/api/auth-config", (_req, res) => res.json({ googleClientId: GOOGLE_CLIENT_ID, configured: Boolean(GOOGLE_CLIENT_ID && SESSION_SECRET) }));
app.get("/api/me", (req, res) => {
  const user = readSession(req);
  res.json({ authenticated: Boolean(user), user: user ? { name: user.name, email: user.email, picture: user.picture } : null, configured: Boolean(GOOGLE_CLIENT_ID && SESSION_SECRET) });
});
app.post("/auth/google", async (req, res) => {
  try {
    if (!GOOGLE_CLIENT_ID || !SESSION_SECRET) return res.status(503).json({ error: "Google login is not configured yet. Add GOOGLE_CLIENT_ID and SESSION_SECRET in Render." });
    const origin = req.headers.origin;
    if (origin && origin !== `https://${req.headers.host}`) return res.status(403).json({ error: "Invalid sign-in origin." });
    const credential = String(req.body?.credential || "");
    if (!credential) return res.status(400).json({ error: "Google credential is missing." });
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: GOOGLE_CLIENT_ID });
    const p = ticket.getPayload();
    if (!p?.sub || !p.email || !p.email_verified) return res.status(401).json({ error: "Use a verified Google account." });
    const session = { sub: p.sub, email: p.email, name: p.name || p.email, picture: p.picture || "", exp: Date.now() + 7 * 24 * 60 * 60 * 1000 };
    const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
    res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${payload}.${sign(payload)}; ${cookieOptions}; Max-Age=604800`);
    res.json({ ok: true, user: { name: session.name, email: session.email, picture: session.picture } });
  } catch {
    res.status(401).json({ error: "Google sign-in failed. Please try again." });
  }
});
app.post("/auth/logout", (_req, res) => {
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=; ${cookieOptions}; Max-Age=0`);
  res.json({ ok: true });
});

// Temporary public mode: workspace APIs are accessible without Google sign-in.
// Keep the per-IP API rate limit above enabled.

app.use(express.static("public"));

const GITHUB_TOKEN = process.env.GITHUB_TOKEN;

app.get("/api/connectors/status", (_req, res) => {
  res.json({
    github: { label: "GitHub", configured: Boolean(GITHUB_TOKEN) },
    google: { label: "Google Drive", configured: false },
    gmail: { label: "Gmail", configured: false },
    notion: { label: "Notion", configured: false },
    slack: { label: "Slack", configured: false }
  });
});

app.get("/api/connectors/github/repos", async (_req, res) => {
  try {
    if (!GITHUB_TOKEN) {
      return res.status(503).json({ error: "GitHub token is not configured. Add GITHUB_TOKEN in Render Environment, then redeploy." });
    }
    const upstream = await fetch("https://api.github.com/user/repos?sort=updated&per_page=100&visibility=all", {
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": `Bearer ${GITHUB_TOKEN}`,
        "X-GitHub-Api-Version": "2022-11-28"
      }
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) return res.status(upstream.status).json({ error: data.message || "GitHub API request failed." });
    res.json({ repos: data.map(repo => ({
      name: repo.full_name,
      description: repo.description,
      private: repo.private,
      branch: repo.default_branch,
      url: repo.html_url,
      updatedAt: repo.updated_at
    })) });
  } catch (error) {
    res.status(500).json({ error: error.message || "Could not load GitHub repositories." });
  }
});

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

    const memory = String(req.body?.memory || "").trim().slice(0, 5000);
    if (memory && safeMessages.length) safeMessages[safeMessages.length - 1].content = "Saved workspace context (use only when relevant):\n" + memory + "\n\nCurrent request:\n" + safeMessages[safeMessages.length - 1].content;

    const upstream = await fetchFreeLLMAPI(`${BASE_URL}/v1/messages`, {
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
      const temporary = [429, 500, 502, 503, 504].includes(upstream.status);
      return res.status(temporary ? 503 : upstream.status).json({
        error: temporary
          ? "FreeLLMAPI is temporarily unavailable or rate-limited. Automatic retries finished; please wait a minute and try again."
          : (data?.error?.message || data?.message || `FreeLLMAPI returned ${upstream.status}`)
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
    } else if (["txt", "md", "csv", "json", "xml", "html"].includes(ext) || req.file.mimetype.startsWith("text/")) {
      extracted = req.file.buffer.toString("utf8");
    } else if (ext === "docx" || req.file.mimetype.includes("wordprocessingml")) {
      const result = await mammoth.extractRawText({ buffer: req.file.buffer });
      extracted = result.value || "";
    } else if (["xlsx", "xls"].includes(ext) || req.file.mimetype.includes("spreadsheet")) {
      const workbook = xlsx.read(req.file.buffer, { type: "buffer" });
      extracted = workbook.SheetNames.map(sheet => "# " + sheet + "\n" + xlsx.utils.sheet_to_csv(workbook.Sheets[sheet])).join("\n\n");
    } else {
      return res.status(415).json({ error: "Supported files: PDF, DOCX, XLSX, XLS, TXT, MD, CSV, JSON, HTML." });
    }
    extracted = extracted.trim().slice(0, 50000);
    if (!extracted) return res.status(422).json({ error: "No readable text found. Scanned/image-only PDFs are not supported yet." });
    const question = String(req.body?.prompt || "Summarize this document and list its key points.");
    const upstream = await fetchFreeLLMAPI(`${BASE_URL}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL, max_tokens: 2048,
        messages: [{ role: "user", content: `Analyze the following uploaded document: ${name}\n\nUser request: ${question}\n\nDOCUMENT TEXT:\n${extracted}` }]
      })
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const temporary = [429, 500, 502, 503, 504].includes(upstream.status);
      return res.status(temporary ? 503 : upstream.status).json({
        error: temporary
          ? "FreeLLMAPI is temporarily unavailable or rate-limited. Automatic retries finished; please wait a minute and try again."
          : (data?.error?.message || data?.message || `FreeLLMAPI returned ${upstream.status}`)
      });
    }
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
    const upstream = await fetchFreeLLMAPI(`${BASE_URL}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: 2048, messages: [{ role: "user", content }] })
    });
    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const temporary = [429, 500, 502, 503, 504].includes(upstream.status);
      return res.status(temporary ? 503 : upstream.status).json({
        error: temporary
          ? "FreeLLMAPI is temporarily unavailable or rate-limited. Automatic retries finished; please wait a minute and try again."
          : (data?.error?.message || data?.message || `FreeLLMAPI returned ${upstream.status}`)
      });
    }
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
    const upstream = await fetchFreeLLMAPI(`${BASE_URL}/v1/messages`, {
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
    if (!upstream.ok) {
      const temporary = [429, 500, 502, 503, 504].includes(upstream.status);
      return res.status(temporary ? 503 : upstream.status).json({
        error: temporary
          ? "FreeLLMAPI is temporarily unavailable or rate-limited. Automatic retries finished; please wait a minute and try again."
          : (data?.error?.message || data?.message || `FreeLLMAPI returned ${upstream.status}`)
      });
    }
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
      const repair = await fetchFreeLLMAPI(`${BASE_URL}/v1/messages`, {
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
      const airportTopic = /airport|bhogapuram|భోగాపురం|విమానాశ్రయ/i.test(topic);
      const title = airportTopic ? "Bhogapuram Airport — 3D Explainer" : topic.slice(0, 90) + " — 3D Explainer";
      const scenes = airportTopic ? [
        { name:"Airport exterior reveal", durationSeconds:6, environment:"Aerial view of a modern airport terminal with landscaped entrance roads", objects:["terminal building","glass facade","control tower","entrance road","signboards"], characters:["travelers","airport staff"], action:"Camera flies toward the terminal as cars arrive and people walk through the entrance", camera:"Wide aerial establishing shot, slow forward drone move", onScreenText:"భోగాపురం అంతర్జాతీయ విమానాశ్రయం" },
        { name:"Terminal check-in", durationSeconds:6, environment:"Bright airport check-in hall with counters and departure displays", objects:["check-in desks","queue barriers","luggage carts","flight information screens"], characters:["passengers with suitcases","check-in staff"], action:"Passengers queue, place bags on the belt and receive boarding passes", camera:"Eye-level tracking shot moving beside the queue", onScreenText:"ప్రయాణికుల చెక్-ఇన్" },
        { name:"Aircraft taxi", durationSeconds:6, environment:"Airport apron beside the terminal and taxiway", objects:["passenger aircraft","jet bridge","ground service vehicle","taxiway markings"], characters:["ground crew","pilots"], action:"Aircraft slowly taxis while ground crew vehicles move nearby", camera:"Low side tracking shot following the aircraft", onScreenText:"రన్‌వే వైపు విమానం ప్రయాణం" },
        { name:"Runway takeoff", durationSeconds:7, environment:"Long airport runway with edge lights and distant control tower", objects:["runway","runway lights","passenger aircraft","control tower"], characters:["air traffic controller"], action:"Aircraft accelerates down the runway, lifts its nose and climbs into the sky", camera:"Low runway-side shot transitioning to a rising follow shot", onScreenText:"విమానం టేకాఫ్" },
        { name:"Airport master view", durationSeconds:6, environment:"High aerial view showing terminal, runway, taxiways and connecting access roads", objects:["terminal complex","runway","taxiways","access highway","parking areas"], characters:["tiny passenger groups","road traffic"], action:"Camera pulls upward to reveal the complete airport layout and moving traffic", camera:"Smooth aerial crane-up and wide orbit", onScreenText:"ఆధునిక విమానాశ్రయ అభివృద్ధి" }
      ] : [
        { name:"Opening overview", durationSeconds:6, environment:"A clear visual setting representing " + topic, objects:["main subject","surrounding environment","supporting structures"], characters:["relevant people"], action:"Reveal the main subject and establish its setting", camera:"Wide establishing shot with slow forward movement", onScreenText:topic.slice(0,60) },
        { name:"Main subject close-up", durationSeconds:6, environment:"A detailed close-up setting related to " + topic, objects:["key components","surface details","context props"], characters:["people interacting with the subject"], action:"Show the important parts and how they are used", camera:"Medium tracking shot into close-up", onScreenText:"ముఖ్యమైన వివరాలు" },
        { name:"How it works", durationSeconds:6, environment:"An explanatory view of " + topic, objects:["moving components","visual indicators","surrounding elements"], characters:["operator or observer"], action:"Demonstrate the central process step by step", camera:"Three-quarter view with smooth orbit", onScreenText:"ఇది ఎలా పనిచేస్తుంది?" },
        { name:"Real-world impact", durationSeconds:6, environment:"A real-world scene showing the effect of " + topic, objects:["people","infrastructure","relevant equipment"], characters:["people affected by or using it"], action:"Show the topic in practical everyday use", camera:"Eye-level cinematic tracking shot", onScreenText:"ప్రజలపై ప్రభావం" },
        { name:"Final reveal", durationSeconds:6, environment:"A broad final view of " + topic, objects:["main subject","surrounding context","highlight elements"], characters:["small groups of people"], action:"Pull back to summarize the complete subject", camera:"Wide pull-back shot with gentle crane-up", onScreenText:"ముఖ్యమైన సంగతులు" }
      ];
      plan = { title, topicType:airportTopic ? "airport" : "other", visualStyle:"Cinematic realistic 3D explainer", scenes, voiceover:"", aspectRatio:"9:16" };
    }
    res.json({ plan, model: plan.title.includes("3D Explainer") ? "local-scene-fallback" : (data.model || MODEL) });
  } catch (error) {
    res.status(500).json({ error: error.message || "Could not create a 3D scene plan." });
  }
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`AI Workspace listening on ${PORT}; provider=FreeLLMAPI`);
});
