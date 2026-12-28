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
      document.querySelector("#chatHistoryPanel").hidden = true;
      document.querySelector("#chatHistoryPanel").style.display = "none";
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
    row.append(button, remove);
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
  messages.push({ role: "user", content: `📎 ${file.name}\n${ask}` });
  saveProjects();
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
    messages.push({ role: "assistant", content: answerNode.textContent });
    saveProjects();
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
document.querySelector("#newChat").addEventListener("click", createNewChat);
document.querySelector("#historyMenu").addEventListener("click", (event) => {
  event.preventDefault();
  event.stopPropagation();
  const panel = document.querySelector("#chatHistoryPanel");
  const opening = panel.hidden || getComputedStyle(panel).display === "none";
  panel.hidden = !opening;
  panel.style.display = opening ? "block" : "none";
  if (opening) renderHistory();
});
document.addEventListener("click", (event) => {
  const panel = document.querySelector("#chatHistoryPanel");
  if (panel && !panel.hidden && !panel.contains(event.target) && !event.target.closest("#historyMenu")) panel.hidden = true;
});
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
