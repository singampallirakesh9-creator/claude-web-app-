import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";

const viewport = document.querySelector("#cityViewport");
const openButton = document.querySelector("#openStudio");
const panel = document.querySelector("#studioPanel");
const closeButton = document.querySelector("#closeStudio");
if (viewport && openButton && panel) {
  let renderer, scene, camera, animationId, running = true, drag = false;
  let previousX = 0, previousY = 0, targetRotation = -0.45, targetTilt = 0.82;
  const movers = [];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function material(color, roughness = 0.82) {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.04 });
  }
  function box(parent, x, y, z, w, h, d, mat) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  }
  function buildCity() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color("#b9d4e6");
    scene.fog = new THREE.Fog("#b9d4e6", 42, 105);
    camera = new THREE.PerspectiveCamera(42, 1, 0.1, 220);
    camera.position.set(26, 24, 30);
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    viewport.replaceChildren(renderer.domElement);

    scene.add(new THREE.HemisphereLight("#eaf5ff", "#65745d", 2.0));
    const sun = new THREE.DirectionalLight("#fff2d5", 3.1);
    sun.position.set(-18, 32, 16); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024); scene.add(sun);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), material("#8eaa83"));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.08; ground.receiveShadow = true; scene.add(ground);

    // City blocks and a central multi-lane road.
    const roadMat = material("#303a43"), laneMat = material("#f4d77b"), sidewalk = material("#c5c2b8");
    box(scene, 0, 0, 0, 120, 0.08, 12, roadMat);
    box(scene, 0, 0, 0, 12, 0.08, 120, roadMat);
    box(scene, 0, 0.04, 6.8, 120, 0.08, 1.6, sidewalk);
    box(scene, 0, 0.04, -6.8, 120, 0.08, 1.6, sidewalk);
    box(scene, 6.8, 0.04, 0, 1.6, 0.08, 120, sidewalk);
    box(scene, -6.8, 0.04, 0, 1.6, 0.08, 120, sidewalk);
    for (let x = -54; x <= 54; x += 8) box(scene, x, 0.09, 0, 3.1, 0.025, 0.16, laneMat);
    for (let z = -54; z <= 54; z += 8) box(scene, 0, 0.09, z, 0.16, 0.025, 3.1, laneMat);

    const colors = ["#e9d4b6", "#d4dfdf", "#d9c7bc", "#c7d5e7", "#e8e0cb", "#c8d8c8"];
    for (let gx = -4; gx <= 4; gx++) for (let gz = -4; gz <= 4; gz++) {
      if (Math.abs(gx) <= 1 || Math.abs(gz) <= 1) continue;
      const x = gx * 11 + (Math.random() - .5) * 1.4;
      const z = gz * 11 + (Math.random() - .5) * 1.4;
      const w = 4.2 + Math.random() * 2.3, d = 4.2 + Math.random() * 2.2, h = 3.5 + Math.random() * 13;
      const building = box(scene, x, 0.08, z, w, h, d, material(colors[Math.floor(Math.random() * colors.length)]));
      // Rooftop block and simple window bands.
      box(scene, x, h + .08, z, w * .38, .7, d * .38, material("#aeb9bd"));
      const windowMat = material("#7897a5", .38);
      for (let floor = 1; floor < Math.floor(h / 2.2); floor++) {
        box(scene, x, floor * 2.15, z + d / 2 + .012, w * .68, .42, .035, windowMat);
      }
      building.userData.building = true;
    }

    // Trees along sidewalks.
    const trunkMat = material("#73543b"), leafMat = material("#3e7650");
    for (let p = -48; p <= 48; p += 12) for (const side of [-1, 1]) {
      const x = p, z = side * 8.4;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.13, .18, 1.4, 7), trunkMat);
      trunk.position.set(x, .8, z); scene.add(trunk);
      const crown = new THREE.Mesh(new THREE.SphereGeometry(.8, 8, 7), leafMat);
      crown.position.set(x, 1.8, z); crown.castShadow = true; scene.add(crown);
      const x2 = side * 8.4, z2 = p;
      const trunk2 = trunk.clone(); trunk2.position.set(x2, .8, z2); scene.add(trunk2);
      const crown2 = crown.clone(); crown2.position.set(x2, 1.8, z2); scene.add(crown2);
    }

    // Animated traffic: cars and a city bus on the two crossing roads.
    function vehicle(color, length, width, x, z, axis, speed, bus = false) {
      const group = new THREE.Group(); scene.add(group);
      box(group, 0, .18, 0, width, bus ? 1.35 : .72, length, material(color));
      box(group, 0, bus ? 1.05 : .78, 0, width * .78, bus ? .58 : .34, length * .54, material("#a9c4ce", .3));
      const wheelMat = material("#20252a");
      for (const wx of [-width * .42, width * .42]) for (const wz of [-length * .32, length * .32]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(.19, .19, .12, 10), wheelMat);
        wheel.rotation.z = Math.PI / 2; wheel.position.set(wx, .2, wz); group.add(wheel);
      }
      group.position.set(x, 0, z);
      movers.push({ group, axis, speed, start: axis === "x" ? x : z, bus });
    }
    vehicle("#f1f1e9", 2.4, 1.15, -35, -2.1, "x", 7);
    vehicle("#d94e3f", 2.2, 1.1, 12, 2.1, "x", -5.5);
    vehicle("#e5b94f", 2.1, 1.05, -3, -35, "z", 6);
    vehicle("#247b9a", 6.8, 1.65, 3.0, 32, "z", -4.5, true);
    vehicle("#3d8b61", 2.2, 1.1, 35, 2.1, "x", -6);

    // Simple elevated metro line crossing the distant edge of the city.
    const viaduct = material("#d2d6d5");
    box(scene, 0, 5.8, -19, 90, .55, 1.2, viaduct);
    for (let x = -42; x <= 42; x += 14) box(scene, x, 0, -19, .7, 5.8, .8, viaduct);
    const train = new THREE.Group(); scene.add(train);
    for (let i = 0; i < 3; i++) {
      const coach = box(train, i * 4.2, 6.15, -19, 3.9, 1.5, 1.05, material("#e8eceb"));
      box(train, i * 4.2, 6.85, -18.44, 2.7, .38, .05, material("#4f91a9", .35));
    }
    movers.push({ group: train, axis: "x", speed: 5, start: -38, metro: true });

    const title = document.querySelector("#sceneTitle");
    const label = document.querySelector("#sceneLabel");
    if (title && label) title.addEventListener("input", () => label.textContent = (title.value || "3D CITY SCENE").toUpperCase());
    resize();
    animate();
  }
  function resize() {
    if (!renderer || !camera) return;
    const w = Math.max(280, viewport.clientWidth), h = Math.max(220, viewport.clientHeight);
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  function animate() {
    animationId = requestAnimationFrame(animate);
    if (running) {
      const t = performance.now() / 1000;
      movers.forEach(m => {
        const span = m.metro ? 76 : 108;
        let v = ((m.start + t * m.speed + span / 2) % span + span) % span - span / 2;
        if (m.axis === "x") m.group.position.x = v; else m.group.position.z = v;
      });
    }
    const radius = 43;
    camera.position.set(Math.cos(targetRotation) * radius, 13 + Math.sin(targetTilt) * 18, Math.sin(targetRotation) * radius);
    camera.lookAt(0, 2.2, 0);
    renderer.render(scene, camera);
  }
  openButton.addEventListener("click", () => {
    panel.hidden = false;
    document.querySelector("#welcome").style.display = "none";
    document.querySelector("#conversation").style.display = "none";
    document.querySelector(".composer-wrap").style.display = "none";
    document.querySelector(".mobile-note").style.display = "none";
    if (!renderer) buildCity(); else resize();
  });
  closeButton.addEventListener("click", () => {
    panel.hidden = true;
    document.querySelector("#welcome").style.display = "";
    document.querySelector("#conversation").style.display = "";
    document.querySelector(".composer-wrap").style.display = "";
    document.querySelector(".mobile-note").style.display = "";
  });
  document.querySelector("#resetCamera").addEventListener("click", () => { targetRotation = -.45; targetTilt = .82; });
  document.querySelector("#playScene").addEventListener("click", event => {
    running = !running; event.currentTarget.textContent = running ? "Pause animation" : "Play animation";
  });
  viewport.addEventListener("pointerdown", event => { drag = true; previousX = event.clientX; previousY = event.clientY; viewport.setPointerCapture(event.pointerId); });
  viewport.addEventListener("pointermove", event => {
    if (!drag) return;
    targetRotation += (event.clientX - previousX) * .008;
    targetTilt = clamp(targetTilt + (event.clientY - previousY) * .006, .25, 1.35);
    previousX = event.clientX; previousY = event.clientY;
  });
  viewport.addEventListener("pointerup", () => drag = false);
  viewport.addEventListener("pointercancel", () => drag = false);
  viewport.addEventListener("wheel", event => { event.preventDefault(); }, { passive: false });
  window.addEventListener("resize", resize);
}
