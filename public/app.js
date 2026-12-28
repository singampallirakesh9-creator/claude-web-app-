const form = document.querySelector("#chatForm");
const input = document.querySelector("#prompt");
const send = document.querySelector("#send");
const fileInput = document.querySelector("#fileInput");
const attachFile = document.querySelector("#attachFile");
const selectedFile = document.querySelector("#selectedFile");
let selectedUpload = null;
const conversation = document.querySelector("#conversation");
const welcome = document.querySelector("#welcome");
const statusEl = document.querySelector("#status");
let messages = [];
let busy = false;

async function checkHealth() {
  try {
    const r = await fetch("/api/health");
    const data = await r.json();
    statusEl.textContent = data.keyConfigured ? `Connected · ${data.model}` : "API key needed in server settings";
  } catch {
    statusEl.textContent = "Connection unavailable";
  }
}
checkHealth();

function addMessage(role, content) {
  welcome.style.display = "none";
  const row = document.createElement("div");
  row.className = `message ${role}`;
  const icon = document.createElement("div");
  icon.className = "role";
  icon.textContent = role === "user" ? "You" : "✳";
  const body = document.createElement("div");
  body.className = "content";
  body.textContent = content;
  row.append(icon, body);
  conversation.append(row);
  conversation.scrollTop = conversation.scrollHeight;
  return body;
}

async function submitMessage(text) {
  if (!text.trim() || busy) return;
  if (selectedUpload) { await analyzeSelectedFile(text.trim()); return; }
  messages.push({ role: "user", content: text.trim() });
  addMessage("user", text.trim());
  input.value = "";
  input.style.height = "auto";
  busy = true;
  send.disabled = true;
  const answerNode = addMessage("assistant", "Thinking…");
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ messages })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Request failed");
    const answer = data.answer || "(No text response)";
    answerNode.textContent = answer;
    messages.push({ role: "assistant", content: answer });
    statusEl.textContent = `Connected · ${data.model || "AI"}`;
  } catch (err) {
    answerNode.textContent = `Error: ${err.message}`;
    messages.pop();
  } finally {
    busy = false;
    send.disabled = false;
    input.focus();
    conversation.scrollTop = conversation.scrollHeight;
  }
}


attachFile.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  selectedUpload = fileInput.files?.[0] || null;
  selectedFile.hidden = !selectedUpload;
  selectedFile.textContent = selectedUpload ? `📎 ${selectedUpload.name} · ${(selectedUpload.size / 1024 / 1024).toFixed(2)} MB  ×` : "";
  selectedFile.onclick = () => { selectedUpload = null; fileInput.value = ""; selectedFile.hidden = true; };
});
async function analyzeSelectedFile(question) {
  if (selectedUpload.size > 8 * 1024 * 1024) {
    addMessage("assistant", "File is too large. Maximum size is 8 MB.");
    return;
  }
  const file = selectedUpload;
  const ask = question || "Summarize this document and list its key points.";
  addMessage("user", `📎 ${file.name}\n${ask}`);
  selectedUpload = null;
  fileInput.value = "";
  selectedFile.hidden = true;
  input.value = "";
  busy = true;
  send.disabled = true;
  const answerNode = addMessage("assistant", "Reading and analyzing your file…");
  try {
    const formData = new FormData();
    formData.append("file", file);
    formData.append("prompt", ask);
    const response = await fetch("/api/analyze-file", { method: "POST", body: formData });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "File analysis failed");
    answerNode.textContent = data.answer || "(No text response)";
    statusEl.textContent = `Connected · ${data.model || "AI"}`;
  } catch (err) {
    answerNode.textContent = `Error: ${err.message}`;
  } finally {
    busy = false;
    send.disabled = false;
    input.focus();
    conversation.scrollTop = conversation.scrollHeight;
  }
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  submitMessage(input.value);
});
input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
});
document.querySelectorAll(".suggestion").forEach((button) => {
  button.addEventListener("click", () => submitMessage(button.dataset.prompt));
});
document.querySelector("#newChat").addEventListener("click", () => {
  messages = [];
  conversation.replaceChildren();
  welcome.style.display = "";
  input.focus();
});
document.querySelector("#mobileMenu").addEventListener("click", () => {
  document.querySelector(".sidebar").classList.toggle("mobile-open");
});
