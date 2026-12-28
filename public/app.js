const form = document.querySelector("#chatForm");
const input = document.querySelector("#prompt");
const send = document.querySelector("#send");
const fileInput = document.querySelector("#fileInput");
const photoInput = document.querySelector("#photoInput");
const videoInput = document.querySelector("#videoInput");
const attachMenu = document.querySelector("#attachMenu");
const attachFile = document.querySelector("#attachFile");
const selectedFile = document.querySelector("#selectedFile");
let selectedUpload = null;
const conversation = document.querySelector("#conversation");
const welcome = document.querySelector("#welcome");
const statusEl = document.querySelector("#status");
let messages = [];
let busy = false;
const PROJECTS_KEY = "ai-workspace-projects-v1";
let projects = [];
let activeProjectId = null;
let activeChatId = null;
function chatTitle(items) {
  const first = (items || []).find(m => m.role === "user");
  return first ? String(first.content).split("\n")[0].slice(0, 42) : "New chat";
}
function loadProjects() {
  try { projects = JSON.parse(localStorage.getItem(PROJECTS_KEY) || "[]"); } catch { projects = []; }
  if (!Array.isArray(projects)) projects = [];
  if (!projects.length) projects = [{ id: "default", name: "My first project", chats: [] }];
  projects.forEach(project => {
    if (!Array.isArray(project.chats)) {
      project.chats = [{ id: "chat-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7), title: chatTitle(project.messages || []), messages: project.messages || [] }];
    }
    if (!project.chats.length) project.chats.push({ id: "chat-" + Date.now(), title: "New chat", messages: [] });
  });
  activeProjectId = projects[0].id;
  activeChatId = projects[0].chats[0].id;
  messages = [...(projects[0].chats[0].messages || [])];
  saveProjects();
  renderProjects();
  renderHistory();
  renderMessages();
}
function saveProjects() {
  const active = projects.find(p => p.id === activeProjectId);
  if (active) {
    active.messages = messages;
    const chat = (active.chats || []).find(c => c.id === activeChatId);
    if (chat) {
      chat.messages = messages;
      if (chat.title === "New chat") chat.title = chatTitle(messages);
    }
  }
  try { localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects)); } catch {}
}
function renderProjects() {
  const list = document.querySelector("#projectList");
  list.replaceChildren();
  projects.forEach(project => {
    const button = document.createElement("button");
    button.className = "project-item" + (project.id === activeProjectId ? " active" : "");
    button.textContent = "▰  " + project.name;
    button.title = project.name;
    button.addEventListener("click", () => switchProject(project.id));
    list.append(button);
  });
}
function renderHistory() {
  const list = document.querySelector("#chatHistoryList");
  if (!list) return;
  list.replaceChildren();
  const project = projects.find(p => p.id === activeProjectId);
  (project?.chats || []).forEach(chat => {
    const row = document.createElement("div");
    row.className = "history-row";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "history-item" + (chat.id === activeChatId ? " active" : "");
    button.textContent = chat.title || "New chat";
    button.title = button.textContent;
    button.addEventListener("click", () => {
      saveProjects();
      activeChatId = chat.id;
      messages = [...(chat.messages || [])];
      renderHistory();
      renderMessages();

    });
    const rename = document.createElement("button");
    rename.type = "button";
    rename.className = "history-rename";
    rename.textContent = "✎";
    rename.title = "Rename chat";
    rename.setAttribute("aria-label", "Rename " + (chat.title || "chat"));
    rename.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const nextTitle = window.prompt("Enter a new chat name:", chat.title || "New chat");
      if (nextTitle === null || !nextTitle.trim()) return;
      chat.title = nextTitle.trim().slice(0, 42);
      saveProjects();
      renderHistory();
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "history-delete";
    remove.textContent = "×";
    remove.title = "Delete chat";
    remove.setAttribute("aria-label", "Delete " + (chat.title || "chat"));
    remove.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!window.confirm("Delete this chat? This cannot be undone.")) return;
      saveProjects();
      const owner = projects.find(p => p.id === activeProjectId);
      if (!owner) return;
      owner.chats = (owner.chats || []).filter(item => item.id !== chat.id);
      if (!owner.chats.length) owner.chats.push({ id: "chat-" + Date.now(), title: "New chat", messages: [] });
      if (activeChatId === chat.id) {
        activeChatId = owner.chats[0].id;
        messages = [...(owner.chats[0].messages || [])];
        renderMessages();
      }
      saveProjects();
      renderHistory();
    });
    row.append(button, rename, remove);
    list.append(row);
  });
}
function renderMessages() {
  conversation.replaceChildren();
  welcome.style.display = messages.length ? "none" : "";
  messages.forEach(message => addMessage(message.role, message.content));
}
function switchProject(id) {
  saveProjects();
  activeProjectId = id;
  const project = projects.find(p => p.id === id);
  activeChatId = project?.chats?.[0]?.id || null;
  messages = [...(project?.chats?.find(c => c.id === activeChatId)?.messages || [])];
  renderProjects();
  renderHistory();
  renderMessages();
}
function createNewChat() {
  saveProjects();
  const project = projects.find(p => p.id === activeProjectId);
  if (!project) return;
  const chat = { id: "chat-" + Date.now(), title: "New chat", messages: [] };
  project.chats = project.chats || [];
  project.chats.unshift(chat);
  activeChatId = chat.id;
  messages = [];
  renderHistory();
  renderMessages();
  input.focus();
}
function createProject() {
  const name = window.prompt("Project name:");
  if (!name || !name.trim()) return;
  saveProjects();
  const firstChat = { id: "chat-" + Date.now(), title: "New chat", messages: [] };
  const project = { id: "p-" + Date.now(), name: name.trim().slice(0, 48), chats: [firstChat], messages: [] };
  projects.unshift(project);
  activeProjectId = project.id;
  activeChatId = firstChat.id;
  messages = [];
  renderProjects();
  renderHistory();
  renderMessages();
  input.focus();
}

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
  saveProjects();
  renderHistory();
  addMessage("user", text.trim());
  input.value = "";
  input.style.height = "auto";
  busy = true;
  send.disabled = true;
  const answerNode = addMessage("assistant", "Thinking…");
  try {
    const create3D = /\b(3d|three.?d|scene|animation|animated|video|explainer|render|cinematic|storyboard|airport|city flythrough)\b/i.test(text.trim()) || /\b(create|make|generate|build|cheyyi|tayaru cheyyi)\b/i.test(text.trim()) && /\b(video|visual|scene|animation|3d|airport|city|story)\b/i.test(text.trim());
    const response = await fetch(create3D ? "/api/3d-plan" : "/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(create3D ? { topic: text.trim() } : { messages, memory: [localStorage.getItem("ws-memory") || "", "User preferences: " + JSON.stringify({language:localStorage.getItem("ws-setting-language")||"auto",responseLength:localStorage.getItem("ws-setting-length")||"balanced",customInstructions:localStorage.getItem("ws-setting-instructions")||""})].join("\n") })
    });
    const responseText = await response.text();
    let data;
    try { data = JSON.parse(responseText); }
    catch { throw new Error("Server returned a web page instead of API JSON (HTTP " + response.status + "). Render deployment may still be starting; refresh and try again."); }
    if (!response.ok) throw new Error(data.error || "Request failed");
    let answer = data.answer || "(No text response)";
    if (create3D && data.plan) {
      const p = data.plan;
      answer = "3D scene plan ready: " + (p.title || text.trim()) + "\nTopic type: " + (p.topicType || "other") + "\nFormat: " + (p.aspectRatio || "9:16") + "\n\n" +
        p.scenes.map((scene, i) => (i + 1) + ". " + scene.name + " (" + (scene.durationSeconds || 5) + "s)\nEnvironment: " + scene.environment + "\nObjects: " + (scene.objects || []).join(", ") + "\nAction: " + scene.action + "\nCamera: " + scene.camera).join("\n\n") +
        (p.voiceover ? "\n\nVoiceover: " + p.voiceover : "");
      try { localStorage.setItem("latest-3d-scene-plan", JSON.stringify(p)); } catch {}
    }
    answerNode.textContent = answer;
    messages.push({ role: "assistant", content: answer });
    saveProjects();
    renderHistory();
    statusEl.textContent = `Connected · ${data.model || "AI"}`;
  } catch (err) {
    answerNode.textContent = `Error: ${err.message}`;
    messages.pop();
    saveProjects();
  } finally {
    busy = false;
    send.disabled = false;
    input.focus();
    conversation.scrollTop = conversation.scrollHeight;
  }
}


attachFile.addEventListener("click", () => { attachMenu.hidden = !attachMenu.hidden; });
document.querySelector("#choosePhoto").addEventListener("click", () => { attachMenu.hidden = true; photoInput.click(); });
document.querySelector("#chooseVideo").addEventListener("click", () => { attachMenu.hidden = true; videoInput.click(); });
document.querySelector("#chooseFile").addEventListener("click", () => { attachMenu.hidden = true; fileInput.click(); });
function setSelectedUpload(file) {
  selectedUpload = file || null;
  selectedFile.hidden = !selectedUpload;
  selectedFile.textContent = selectedUpload ? `📎 ${selectedUpload.name} · ${(selectedUpload.size / 1024 / 1024).toFixed(2)} MB  ×` : "";
  selectedFile.onclick = () => { selectedUpload = null; fileInput.value = ""; photoInput.value = ""; videoInput.value = ""; selectedFile.hidden = true; };
}
fileInput.addEventListener("change", () => setSelectedUpload(fileInput.files?.[0] || null));
photoInput.addEventListener("change", () => setSelectedUpload(photoInput.files?.[0] || null));
videoInput.addEventListener("change", () => setSelectedUpload(videoInput.files?.[0] || null));
async function analyzeSelectedFile(question) {
  const file = selectedUpload;
  if (!file) return;
  const isImage = file.type.startsWith("image/");
  const isVideo = file.type.startsWith("video/");
  if (!isImage && !isVideo && file.size > 8 * 1024 * 1024) {
    addMessage("assistant", "Document is too large. Maximum size is 8 MB."); return;
  }
  const ask = question || (isVideo ? "Describe this video." : isImage ? "Describe this image." : "Summarize this document and list its key points.");
  messages.push({ role: "user", content: `📎 ${file.name}\n${ask}` });
  saveProjects(); addMessage("user", `📎 ${file.name}\n${ask}`);
  selectedUpload = null; fileInput.value = ""; selectedFile.hidden = true; input.value = "";
  busy = true; send.disabled = true;
  const answerNode = addMessage("assistant", isVideo ? "Preparing video frames…" : isImage ? "Analyzing image…" : "Reading file…");
  try {
    let response;
    if (isImage || isVideo) {
      const frames = [];
      if (isImage) {
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        frames.push(canvas.toDataURL("image/jpeg", 0.72));
      } else {
        const url = URL.createObjectURL(file);
        try {
          const video = document.createElement("video"); video.src = url; video.muted = true; video.playsInline = true;
          await new Promise((resolve, reject) => { video.onloadedmetadata = resolve; video.onerror = () => reject(new Error("Could not open video.")); });
          const count = Math.min(6, Math.max(1, Math.ceil(video.duration / 8)));
          for (let i = 0; i < count; i++) {
            video.currentTime = Math.min(video.duration * (i + 0.5) / count, Math.max(0, video.duration - 0.1));
            await new Promise((resolve, reject) => { video.onseeked = resolve; video.onerror = () => reject(new Error("Could not extract video frames.")); });
            const canvas = document.createElement("canvas");
            const scale = Math.min(1, 768 / Math.max(video.videoWidth, video.videoHeight));
            canvas.width = Math.max(1, Math.round(video.videoWidth * scale)); canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
            canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
            frames.push(canvas.toDataURL("image/jpeg", 0.62));
          }
        } finally { URL.revokeObjectURL(url); }
      }
      response = await fetch("/api/analyze-media", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ filename: file.name, prompt: ask, frames }) });
    } else {
      const formData = new FormData(); formData.append("file", file); formData.append("prompt", ask);
      response = await fetch("/api/analyze-file", { method: "POST", body: formData });
    }
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "Analysis failed");
    answerNode.textContent = data.answer || "(No text response)";
    messages.push({ role: "assistant", content: answerNode.textContent }); saveProjects();
    statusEl.textContent = `Connected · ${data.model || "AI"}`;
  } catch (err) { answerNode.textContent = `Error: ${err.message}`; }
  finally { busy = false; send.disabled = false; input.focus(); conversation.scrollTop = conversation.scrollHeight; }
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
document.querySelector("#newChat").addEventListener("click", createNewChat);
document.querySelector("#newProject").addEventListener("click", createProject);
loadProjects();
const mobileMenu = document.querySelector("#mobileMenu");
const sidebar = document.querySelector(".sidebar");
mobileMenu.type = "button";
mobileMenu.setAttribute("aria-expanded", "false");
mobileMenu.addEventListener("click", (event) => {
  event.preventDefault();
  event.stopPropagation();
  const isOpen = sidebar.classList.toggle("mobile-open");
  mobileMenu.setAttribute("aria-expanded", String(isOpen));
});
document.addEventListener("click", (event) => {
  if (window.innerWidth <= 700 && sidebar.classList.contains("mobile-open") &&
      !sidebar.contains(event.target) && !mobileMenu.contains(event.target)) {
    sidebar.classList.remove("mobile-open");
    mobileMenu.setAttribute("aria-expanded", "false");
  }
});
sidebar.addEventListener("click", (event) => {
  if (window.innerWidth <= 700 && event.target.closest(".project-item, #newChat, #newProject")) {
    sidebar.classList.remove("mobile-open");
    mobileMenu.setAttribute("aria-expanded", "false");
  }
});
