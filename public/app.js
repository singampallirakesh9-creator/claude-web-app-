const form = document.getElementById("chatForm");
const promptInput = document.getElementById("prompt");
const conversation = document.getElementById("conversation");
const welcome = document.getElementById("welcome");
const sendButton = document.getElementById("send");
const statusText = document.getElementById("status");
const newChatButton = document.getElementById("newChat");
const mobileMenu = document.getElementById("mobileMenu");

let messages = [];
let busy = false;

async function checkConnection() {
  try {
    const response = await fetch("/api/health");
    if (!response.ok) throw new Error("Offline");
    statusText.textContent = "Connected";
  } catch {
    statusText.textContent = "Connection unavailable";
  }
}

function addMessage(role, text) {
  const message = document.createElement("div");
  message.style.cssText = `
    padding: 16px;
    margin: 12px 0;
    border-radius: 12px;
    background: ${role === "user" ? "#eeeae4" : "#ffffff"};
    line-height: 1.7;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  `;

  const label = document.createElement("strong");
  label.textContent = role === "user" ? "You" : "AI Assistant";

  const content = document.createElement("div");
  content.textContent = text;
  content.style.marginTop = "8px";

  message.append(label, content);
  conversation.appendChild(message);
  message.scrollIntoView({ behavior: "smooth", block: "end" });

  return content;
}

async function sendMessage(text) {
  if (busy || !text.trim()) return;

  busy = true;
  welcome.style.display = "none";
  promptInput.value = "";
  sendButton.disabled = true;

  messages.push({ role: "user", content: text });
  addMessage("user", text);

  const replyElement = addMessage("assistant", "Thinking...");

  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ messages })
    });

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Request failed");
    }

    const reply =
      data.reply ||
      data.message ||
      data.content?.map(item => item.text || "").join("") ||
      "No response received.";

    replyElement.textContent = reply;
    messages.push({ role: "assistant", content: reply });
    statusText.textContent = "Connected";

  } catch (error) {
    replyElement.textContent = "Error: " + error.message;
    messages.pop();
    statusText.textContent = "Connection error";
  } finally {
    busy = false;
    sendButton.disabled = false;
    promptInput.focus();
  }
}

form.addEventListener("submit", event => {
  event.preventDefault();
  sendMessage(promptInput.value);
});

document.querySelectorAll(".suggestion").forEach(button => {
  button.addEventListener("click", () => {
    sendMessage(button.dataset.prompt);
  });
});

newChatButton.addEventListener("click", () => {
  messages = [];
  conversation.innerHTML = "";
  welcome.style.display = "";
  promptInput.value = "";
  statusText.textContent = "New conversation";
});

mobileMenu.addEventListener("click", () => {
  document.querySelector(".sidebar").classList.toggle("mobile-open");
});

checkConnection();
