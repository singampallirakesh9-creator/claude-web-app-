(() => {
  // Temporary public mode: show the workspace without Google sign-in.
  const gate = document.getElementById("loginGate");
  const app = document.querySelector(".app");
  if (gate) gate.hidden = true;
  if (app) app.style.visibility = "";
  const accountPanel = document.getElementById("accountPanel");
  if (accountPanel) accountPanel.hidden = true;
})();