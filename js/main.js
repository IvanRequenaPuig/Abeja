/* ==========================================================================
   Vida de la abeja · JS principal
   - Carga el modelo 3D (Three.js, incluido en js/vendor)
   - La abeja sigue el scroll: baja cuando bajas, sube cuando subes y se
     coloca a la izquierda o a la derecha según la sección (data-bee).
   ========================================================================== */
import { THREE, GLTFLoader } from "./vendor/three-bundle.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10); // smootherstep
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------- Navbar: fondo al hacer scroll + cerrar menú móvil al elegir ---------- */
const nav = $("#nav");
const menu = $("#menu");
$$("#menu .nav-link").forEach((a) =>
  a.addEventListener("click", () => {
    if (menu.classList.contains("show") && window.bootstrap) {
      window.bootstrap.Collapse.getOrCreateInstance(menu).hide();
    }
  })
);

/* ---------- Parallax de las imágenes decorativas ---------- */
const decos = $$(".deco[data-speed]").map((el) => ({ el, speed: parseFloat(el.dataset.speed) || 0 }));
function updateParallax() {
  if (reduceMotion) return;
  const vh = innerHeight;
  for (const d of decos) {
    const parent = d.el.parentElement;
    const r = parent.getBoundingClientRect();
    if (r.bottom < -200 || r.top > vh + 200) continue;
    const center = r.top + r.height / 2 - vh / 2; // 0 cuando la sección está centrada
    d.el.style.transform = `translate3d(0, ${(-center * d.speed).toFixed(1)}px, 0)`;
  }
}

/* ---------- Poses clave de la abeja (data-bee="x,y,giroY,cabeceoX,alabeoZ,escala") ---------- */
const stops = $$("[data-bee]").map((el) => {
  const [x, y, ry, rx, rz, s] = el.dataset.bee.split(",").map(Number);
  return { el, x, y, ry, rx, rz, s, center: 0 };
});
function measureStops() {
  for (const s of stops) {
    if (!s.el) continue;
    const r = s.el.getBoundingClientRect();
    s.center = r.top + scrollY + r.height / 2;
  }
}
function poseAtScroll(sy) {
  const probe = sy + innerHeight * 0.5;
  if (probe <= stops[0].center) return stops[0];
  const last = stops[stops.length - 1];
  if (probe >= last.center) return last;
  let i = 0;
  while (i < stops.length - 2 && probe > stops[i + 1].center) i++;
  const a = stops[i], b = stops[i + 1];
  const t = smooth(clamp((probe - a.center) / (b.center - a.center), 0, 1));
  return {
    x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t),
    ry: lerp(a.ry, b.ry, t), rx: lerp(a.rx, b.rx, t), rz: lerp(a.rz, b.rz, t),
    s: lerp(a.s, b.s, t),
  };
}

/* ---------- Escena 3D ---------- */
const canvas = $("#bee-canvas");
const loader = $("#loader");
const loaderBar = $("#loader-bar");
const loaderMsg = $("#loader-msg");

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
} catch (e) {
  loaderMsg.textContent = "Tu navegador no puede mostrar la animación 3D.";
  setTimeout(() => loader.classList.add("is-done"), 1200);
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
camera.position.set(0, 0, 10);
const FOV_H = () => 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;

// Luces
scene.add(new THREE.HemisphereLight(0xfff4d6, 0x2a3310, 1.1));
const key = new THREE.DirectionalLight(0xffffff, 2.4);
key.position.set(3, 4, 6);
scene.add(key);
const rim = new THREE.DirectionalLight(0x9bff3a, 2.2);
rim.position.set(-4, 2, -3);
scene.add(rim);

const rig = new THREE.Group();   // posición en pantalla
const pivot = new THREE.Group(); // rotaciones
rig.add(pivot);
scene.add(rig);

let mixer = null;
let hover = null;
let ready = false;
const BASE = 4.4; // tamaño de la abeja (unidades de mundo) con escala 1

function makeBeeMaterial(old, specTex) {
  const mat = new THREE.MeshStandardMaterial({
    map: old.map,
    normalMap: old.normalMap,
    aoMap: old.aoMap,
    roughness: 0.55,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  if (mat.map) mat.map.colorSpace = THREE.SRGBColorSpace;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tSpec = { value: specTex };
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D tSpec;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        // Máscara: las alas (y los ojos) conservan su color original, el cuerpo vira a verde neón.
        float wing = texture2D(tSpec, vMapUv).r;
        float lum = max(diffuseColor.r, diffuseColor.g);
        vec3 neon = vec3(lum * 0.42, lum * 1.15, lum * 0.02);
        diffuseColor.rgb = mix(mix(diffuseColor.rgb, neon, 0.68), diffuseColor.rgb, wing);`
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float fres = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.6);
        totalEmissiveRadiance += vec3(0.30, 1.0, 0.08) * fres * 0.55 * (1.0 - wing);`
      );
  };
  return mat;
}

function loadBee() {
  const specTex = new THREE.TextureLoader().load("assets/models/bee-wing-mask.png");
  specTex.colorSpace = THREE.NoColorSpace;

  new GLTFLoader().load(
    "assets/models/Bee.glb",
    (gltf) => {
      const model = gltf.scene;
      model.traverse((o) => {
        if (o.isMesh || o.isSkinnedMesh) {
          o.material = makeBeeMaterial(o.material, specTex);
          o.frustumCulled = false;
        }
      });
      // Centrar y normalizar tamaño (el modelo viene en centímetros y con huesos:
      // hay que actualizar matrices y medir la malla "skinned" a mano)
      model.updateMatrixWorld(true);
      const box = new THREE.Box3();
      model.traverse((o) => {
        if (o.isSkinnedMesh) {
          o.computeBoundingBox();
          box.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld));
        }
      });
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const k = BASE / Math.max(size.x, size.y, size.z);
      model.position.sub(center.multiplyScalar(k));
      model.scale.multiplyScalar(k);
      pivot.add(model);

      mixer = new THREE.AnimationMixer(model);
      const clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
      const name = Object.keys(clips).find((n) => n.includes("hover")) || Object.keys(clips)[0];
      if (name) {
        hover = mixer.clipAction(clips[name]);
        hover.play();
      }
      ready = true;
      loaderBar.style.width = "100%";
      setTimeout(() => loader.classList.add("is-done"), 250);
    },
    (e) => {
      if (e.total) loaderBar.style.width = Math.round((e.loaded / e.total) * 100) + "%";
    },
    (err) => {
      console.error(err);
      loaderMsg.textContent =
        location.protocol === "file:"
          ? "Abre el proyecto con un servidor local (por ejemplo, Live Server de VS Code); el navegador bloquea el modelo 3D desde file://"
          : "No se ha podido cargar el modelo 3D.";
    }
  );
}

/* ---------- Tamaño ---------- */
let W = 1, H = 1, bp = 1;
function resize() {
  W = innerWidth; H = innerHeight;
  renderer.setSize(W, H, false);
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  bp = W < 576 ? 0 : W < 992 ? 1 : 2; // 0 móvil, 1 tablet, 2 escritorio
  measureStops();
  updateParallax();
}
addEventListener("resize", resize);
addEventListener("load", () => { measureStops(); updateParallax(); });
if (document.fonts) document.fonts.ready.then(() => { measureStops(); });

/* ---------- Bucle ---------- */
const cur = { x: 0, y: 0, ry: 0, rx: 0, rz: 0, s: 1 };
let lagY = scrollY, prevY = scrollY, vel = 0;
const clock = new THREE.Clock();
let t0 = 0;

function frame() {
  requestAnimationFrame(frame);
  const dtReal = Math.min(clock.getDelta(), 0.25);
  const dt = Math.min(dtReal, 0.05);
  t0 += dt;

  const sy = scrollY;
  const rawVel = (sy - prevY) / Math.max(dt, 0.001) / H; // pantallas por segundo
  prevY = sy;
  vel = lerp(vel, clamp(rawVel, -4, 4), 1 - Math.exp(-dtReal * 8));
  lagY = lerp(lagY, sy, reduceMotion ? 1 : 1 - Math.exp(-dtReal * 4.5));

  nav.classList.toggle("is-solid", sy > 40);
  updateParallax();

  if (!ready) { renderer.render(scene, camera); return; }

  const tgt = poseAtScroll(sy);
  const f = reduceMotion ? 1 : 1 - Math.exp(-dtReal * 3.2); // amortiguación independiente de los fps

  // Ajustes por tamaño de pantalla
  const xMul = bp === 0 ? 0.55 : bp === 1 ? 0.8 : 1;
  const sMul = bp === 0 ? 0.5 : bp === 1 ? 0.55 : 1;
  const yShift = bp === 0 ? -0.62 : bp === 1 ? -0.45 : 0;
  const yMul = bp === 0 ? 0.2 : bp === 1 ? 0.3 : 1; // en móvil la abeja vuela por la parte baja para no tapar el texto

  // Dirección: hacia dónde se desplaza horizontalmente
  const dx = tgt.x - cur.x;

  // La abeja baja con el scroll hacia abajo y sube con el scroll hacia arriba
  const dip = reduceMotion ? 0 : clamp((sy - lagY) / H, -0.45, 0.45);

  cur.x = lerp(cur.x, tgt.x, f);
  cur.y = lerp(cur.y, tgt.y, f);
  cur.ry = lerp(cur.ry, tgt.ry, f);
  cur.rx = lerp(cur.rx, tgt.rx, f);
  cur.rz = lerp(cur.rz, tgt.rz, f);
  cur.s = lerp(cur.s, tgt.s, f);

  const bob = reduceMotion ? 0 : Math.sin(t0 * 1.7) * 0.012;
  const halfH = FOV_H() / 2, halfW = halfH * camera.aspect;
  rig.position.set(
    cur.x * xMul * halfW,
    (cur.y * yMul + yShift - dip * 0.85 + bob) * halfH,
    0
  );
  rig.scale.setScalar(cur.s * sMul * (bp === 0 ? Math.min(1, W / 420) : 1));

  // Orientación: pose + inclinación según el movimiento
  pivot.rotation.order = "YXZ";
  pivot.rotation.y = THREE.MathUtils.degToRad(cur.ry) + clamp(dx, -1, 1) * 0.35;
  pivot.rotation.x = THREE.MathUtils.degToRad(cur.rx) + clamp(dip, -0.5, 0.5) * 0.9 + (reduceMotion ? 0 : Math.sin(t0 * 1.3) * 0.03);
  pivot.rotation.z = THREE.MathUtils.degToRad(cur.rz) - clamp(dx, -1, 1) * 0.25;

  // Las alas aletean más rápido cuando haces scroll
  if (mixer) {
    const boost = reduceMotion ? 0.4 : 1 + Math.min(Math.abs(vel) * 0.9, 2.2);
    mixer.update(dt * boost);
  }
  renderer.render(scene, camera);
}

resize();
loadBee();
frame();

// Depuración opcional: ?pose=x,y,ry,rx,rz,s fija una pose para probar
const forced = new URLSearchParams(location.search).get("pose");
if (forced) {
  const [x, y, ry, rx, rz, s] = forced.split(",").map(Number);
  stops.splice(0, stops.length, { x, y, ry, rx, rz, s, center: 0 }, { x, y, ry, rx, rz, s, center: 1e9 });
}
