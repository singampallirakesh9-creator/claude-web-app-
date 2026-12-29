(() => {
  const gate=document.getElementById("loginGate");
  const app=document.querySelector(".app");
  const message=document.getElementById("loginMessage");
  const button=document.getElementById("googleButton");
  const say=t=>{if(message)message.textContent=t;};
  async function refresh(){
    gate.hidden=false; app.style.visibility="hidden";
    try{
      const [meRes,cfgRes]=await Promise.all([fetch("/api/me"),fetch("/api/auth-config")]);
      const me=await meRes.json(),cfg=await cfgRes.json();
      if(me.authenticated){
        gate.hidden=true;app.style.visibility="";
        const name=document.getElementById("accountName"),email=document.getElementById("accountEmail"),avatar=document.getElementById("accountAvatar");
        if(name)name.textContent=me.user.name;if(email)email.textContent=me.user.email;if(avatar)avatar.textContent=(me.user.name||"A").trim().charAt(0).toUpperCase();
        return;
      }
      if(!cfg.configured){say("Google login setup pending. Admin must add GOOGLE_CLIENT_ID and SESSION_SECRET in Render.");return;}
      say("Sign in securely with Google.");
      const start=Date.now();
      const wait=()=>{if(window.google?.accounts?.id){window.google.accounts.id.initialize({client_id:cfg.googleClientId,callback:async response=>{
        say("Verifying your Google account…");
        try{const r=await fetch("/auth/google",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({credential:response.credential})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Sign-in failed");location.reload();}
        catch(e){say(e.message);}
      }});window.google.accounts.id.renderButton(button,{theme:"outline",size:"large",shape:"pill",text:"continue_with",width:260});}
      else if(Date.now()-start<12000)setTimeout(wait,250);else say("Google sign-in could not load. Refresh the page.");};wait();
    }catch{say("Could not check sign-in. Refresh the page.");}
  }
  document.getElementById("logoutButton")?.addEventListener("click",async()=>{await fetch("/auth/logout",{method:"POST"});location.reload();});
  refresh();
})();