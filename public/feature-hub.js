(() => {
const $=s=>document.querySelector(s);
const top=$(".topbar");
if(!top||$("#featureHubButton"))return;
const btn=document.createElement("button");btn.id="featureHubButton";btn.type="button";btn.textContent="☷ Features";btn.className="feature-hub-button";top.insertBefore(btn,$("#status"));
const overlay=document.createElement("div");overlay.id="featureHub";overlay.className="feature-hub";overlay.hidden=true;
overlay.innerHTML='<div class="feature-hub-card"><div class="feature-hub-head"><h2>Rakesh AI Workspace</h2><button type="button" id="featureHubClose">✕</button></div><p>Choose a workspace feature</p><div class="feature-grid"><button data-go="chats">☷<b>Chats</b><small>Chat history and AI</small></button><button data-go="projects">▣<b>Projects</b><small>Project workspaces</small></button><button data-go="files">▤<b>Files</b><small>PDF, text, images, video</small></button><button data-go="connectors">⌁<b>Connectors</b><small>External app connections</small></button><button data-go="skills">✧<b>Skills</b><small>Reusable workflows</small></button><button data-go="memory">◉<b>Memory</b><small>Saved browser notes</small></button><button data-go="voice">◖<b>Voice</b><small>Speak and listen</small></button><button data-go="code">⌘<b>Code</b><small>Code editor</small></button><button data-go="artifacts">▧<b>Artifacts</b><small>HTML preview and download</small></button><button data-go="scheduled">◷<b>Scheduled</b><small>Browser reminders</small></button><button data-go="studio">🎬<b>3D / Video Studio</b><small>Telugu explainer scene preview</small></button></div><p class="feature-hub-note">Some tools are browser-local or prototypes. External integrations and full MP4 rendering are not yet connected.</p></div>';
document.body.append(overlay);
function open(){overlay.hidden=false;}function close(){overlay.hidden=true;}
btn.addEventListener("click",open);$("#featureHubClose").addEventListener("click",close);overlay.addEventListener("click",e=>{if(e.target===overlay)close();});
overlay.addEventListener("click",e=>{const b=e.target.closest("[data-go]");if(!b)return;const view=b.dataset.go;close();if(view==="studio"){$("#openStudio").click();return;}const target=document.querySelector('.ws-nav [data-view="'+view+'"]');if(target){target.click();}else if(view==="chats"){$("#newChat").click();}});
})();
