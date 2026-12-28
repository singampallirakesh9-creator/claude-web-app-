import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const viewport=document.querySelector("#cityViewport"), openButton=document.querySelector("#openStudio"), panel=document.querySelector("#studioPanel"), closeButton=document.querySelector("#closeStudio");
if(viewport&&openButton&&panel){
 let renderer,scene,camera,raf,running=true,recording=false,recorder,chunks=[],start=0,shot=0;
 const movers=[],clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const mat=(c,r=.8,m=0)=>new THREE.MeshStandardMaterial({color:c,roughness:r,metalness:m});
 function block(parent,x,y,z,w,h,d,m){const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y+h/2,z);o.castShadow=true;o.receiveShadow=true;parent.add(o);return o;}
 function cylinder(parent,x,y,z,rt,rb,h,m){const o=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,16),m);o.position.set(x,y+h/2,z);o.castShadow=true;parent.add(o);return o;}
 function buildAirport(){
  scene=new THREE.Scene();scene.background=new THREE.Color("#a9c9df");scene.fog=new THREE.Fog("#a9c9df",100,260);
  camera=new THREE.PerspectiveCamera(43,1,.1,500);
  renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;viewport.replaceChildren(renderer.domElement);
  scene.add(new THREE.HemisphereLight("#e8f5ff","#66765a",2.1));const sun=new THREE.DirectionalLight("#fff1d5",3);sun.position.set(-50,90,45);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);scene.add(sun);
  const grass=mat("#72946b"),concrete=mat("#858d91"),asphalt=mat("#343b42"),white=mat("#f2eee3"),glass=mat("#4e8294",.25,.25),silver=mat("#d7dcdf",.38,.5),blue=mat("#17618a"),dark=mat("#20282e");
  block(scene,0,-1,0,260,1,190,grass);
  // runway, taxiway, markings
  block(scene,0,.02,-48,210,.16,22,asphalt);block(scene,0,.03,-24,185,.12,10,concrete);
  for(let x=-95;x<100;x+=13)block(scene,x,.12,-48,6,.025,.28,white);
  for(let x=-95;x<=95;x+=8){block(scene,x,.12,-58,.3,.03,.5,white);block(scene,x,.12,-38,.3,.03,.5,white);}
  for(const x of [-98,98])for(const z of [-57,-39]){const lamp=new THREE.Mesh(new THREE.SphereGeometry(.35,8,8),mat("#f8e8a5",.2));lamp.position.set(x,.7,z);scene.add(lamp);}
  // terminal main body and glass facade
  block(scene,0,1,13,70,12,18,mat("#d9d8d1"));block(scene,0,1,3,72,9,2,glass);
  block(scene,-20,13,13,26,1.2,19,white);block(scene,20,13,13,26,1.2,19,white);
  for(let x=-30;x<=30;x+=6){block(scene,x,1,2.7,.35,9,.5,silver);block(scene,x,1,23,.35,9,.5,silver);}
  // terminal sign
  block(scene,0,8,1.9,18,2,.3,blue);
  // control tower
  cylinder(scene,43,1,24,3.4,4.5,24,mat("#d8dadd"));block(scene,43,24,24,8,4,8,glass);block(scene,43,28,24,9,.6,9,dark);
  // jet bridge
  block(scene,-38,5,-2,15,1.3,2,silver);
  // airport access road
  block(scene,-65,.03,37,130,.12,9,asphalt);for(let x=-62;x<0;x+=12)block(scene,x,.11,37,5,.025,.18,white);
  // landscaping trees
  for(let x=-88;x<90;x+=13){cylinder(scene,x,.2,48,.22,.35,2,mat("#74513b"));const crown=new THREE.Mesh(new THREE.SphereGeometry(1.7,10,8),mat("#39734b"));crown.position.set(x,3,48);crown.castShadow=true;scene.add(crown);}
  // aircraft model, nose along +X
  const plane=new THREE.Group();scene.add(plane);
  const fus=new THREE.Mesh(new THREE.CylinderGeometry(.85,.85,17,16),white);fus.rotation.z=Math.PI/2;fus.position.y=3.3;plane.add(fus);
  const nose=new THREE.Mesh(new THREE.ConeGeometry(.85,3.1,16),white);nose.rotation.z=-Math.PI/2;nose.position.set(10,3.3,0);plane.add(nose);
  block(plane,-.5,2.9,0,8,.18,18,silver);
  for(const z of [-3.6,3.6]){cylinder(plane,0,1.5,z,.7,.7,1.5,blue);const engine=new THREE.Mesh(new THREE.CylinderGeometry(.7,.7,2.4,12),dark);engine.rotation.z=Math.PI/2;engine.position.set(-1.3,2.4,z);plane.add(engine);}
  plane.position.set(-80,0,-48);movers.push({type:"plane",obj:plane});
  // service vehicles
  function car(x,z,color,scale=1,speed=5){const g=new THREE.Group();block(g,0,.4,0,2.1*scale,.8,4*scale,mat(color));block(g,0,1.1,0,1.6*scale,.65,2*scale,glass);for(const a of [-.7,.7])for(const b of [-1.2,1.2]){const w=new THREE.Mesh(new THREE.CylinderGeometry(.25*scale,.25*scale,.16,10),dark);w.rotation.z=Math.PI/2;w.position.set(a*scale,.3,b*scale);g.add(w);}g.position.set(x,0,z);scene.add(g);movers.push({type:"car",obj:g,z,speed,origin:x});}
  car(-50,31,"#f1f1e9",1,5);car(-20,34,"#d4a13b",.9,6);car(25,30,"#d94b3f",1,-4);
  // apron markings and parked aircraft silhouettes
  block(scene,-35,.12,-8,32,.06,.35,white);block(scene,35,.12,-8,32,.06,.35,white);
  for(let i=0;i<5;i++){const p=new THREE.Group();scene.add(p);const body=new THREE.Mesh(new THREE.CylinderGeometry(.42,.42,11,10),white);body.rotation.z=Math.PI/2;p.add(body);block(p,0,-.1,0,5,.12,10,silver);p.position.set(-55+i*27,1,-4);p.scale.set(.55,.55,.55);}
  resize();start=performance.now();animate();
 }
 const shots=[
  {name:"BHOGAPURAM AIRPORT · GRAND REVEAL",p:[105,72,112],look:[0,4,-12]},
  {name:"TERMINAL · PASSENGER ARRIVAL",p:[-72,29,68],look:[0,7,12]},
  {name:"AIRCRAFT · TAXIING TO RUNWAY",p:[-52,17,-75],look:[5,3,-48]},
  {name:"RUNWAY · TAKEOFF SEQUENCE",p:[-92,12,-51],look:[5,4,-48]},
  {name:"AIRPORT · AERIAL MASTER VIEW",p:[25,125,35],look:[0,0,-8]}
 ];
 function resize(){if(!renderer||!camera)return;const w=Math.max(280,viewport.clientWidth),h=Math.max(240,viewport.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
 function animate(){raf=requestAnimationFrame(animate);const t=(performance.now()-start)/1000;const duration=12;shot=Math.floor(t/duration)%shots.length;const s=shots[shot];if(running){const local=(t%duration)/duration;const drift=Math.sin(local*Math.PI*2)*3;camera.position.set(s.p[0]+drift,s.p[1],s.p[2]+drift);camera.lookAt(...s.look);
  movers.forEach(m=>{if(m.type==="plane"){m.obj.position.x=-80+((t*9)%165);m.obj.position.y=1+Math.max(0,Math.sin(t*.9))*1.5;}else{m.obj.position.x=((m.origin+t*m.speed+85)%170)-85;}});
 }const label=document.querySelector("#sceneLabel");if(label)label.textContent=s.name;renderer.render(scene,camera);}
 openButton.addEventListener("click",()=>{panel.hidden=false;for(const q of ["#welcome","#conversation",".composer-wrap",".mobile-note"]){const e=document.querySelector(q);if(e)e.style.display="none";}if(!renderer)buildAirport();else resize();});
 closeButton.addEventListener("click",()=>{panel.hidden=true;for(const q of ["#welcome","#conversation",".composer-wrap",".mobile-note"]){const e=document.querySelector(q);if(e)e.style.display="";}});
 document.querySelector("#resetCamera")?.addEventListener("click",()=>{start=performance.now();running=true;});
 document.querySelector("#playScene")?.addEventListener("click",e=>{running=!running;e.currentTarget.textContent=running?"Pause animation":"Play animation";});
 document.querySelector("#recordVideo")?.addEventListener("click",()=>{
  if(!renderer||recording)return;const canvas=renderer.domElement;if(!canvas.captureStream||!window.MediaRecorder){alert("Video recording is not supported in this browser. Try Chrome.");return;}
  const stream=canvas.captureStream(30);let mime="video/webm;codecs=vp9";if(!MediaRecorder.isTypeSupported(mime))mime="video/webm";
  try{recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:6000000});}catch{alert("Browser video recording could not start.");return;}
  chunks=[];recording=true;const b=document.querySelector("#recordVideo");b.textContent="Recording… (tap to stop)";
  recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};recorder.onstop=()=>{const blob=new Blob(chunks,{type:"video/webm"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="Bhogapuram_Airport_3D_Preview.webm";a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);recording=false;b.textContent="Record 3D video";};
  if(b.dataset.stop==="1"){recorder.stop();b.dataset.stop="0";return;}
  recorder.start();b.dataset.stop="1";b.onclick=()=>{if(recorder?.state==="recording")recorder.stop();b.dataset.stop="0";};
  setTimeout(()=>{if(recorder?.state==="recording"){recorder.stop();b.dataset.stop="0";}},60000);
 });
 viewport.addEventListener("pointerdown",()=>{});window.addEventListener("resize",resize);
}
