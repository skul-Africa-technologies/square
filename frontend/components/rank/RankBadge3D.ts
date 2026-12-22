/* eslint-disable @typescript-eslint/no-explicit-any */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const HH = 366 / 296;
const Y1 = 0.2329;
const DEPTH = 0.13, BT = 0.03, BS = 0.022;

const EDGE: Record<string, [number, number, number]> = {
  nobis: [30, 110, 230], node: [239, 15, 55], byte: [0, 151, 223], pixel: [104, 51, 233], pioneer: [82, 173, 9],
  sentinel: [0, 153, 176], validator: [7, 159, 75], protocol: [54, 78, 210], nexus: [130, 41, 198],
  overclock: [251, 118, 1], quantum: [11, 92, 232], sovereign: [90, 31, 145], infinity: [80, 107, 203],
};

const rad = (d: number) => d * Math.PI / 180;
const easeOut = (x: number) => 1 - Math.pow(1 - Math.min(Math.max(x, 0), 1), 3);

function hexShape() {
  const h = HH / 2, yv = h - Y1 * HH;
  const s = new THREE.Shape();
  s.moveTo(0, h); s.lineTo(0.5, yv); s.lineTo(0.5, -yv); s.lineTo(0, -h);
  s.lineTo(-0.5, -yv); s.lineTo(-0.5, yv); s.closePath();
  return s;
}

export interface RankLike {
  n: string;
  c: string;
  t: number;
}

export interface BadgeController {
  set(rank: RankLike, tier: number, rm: boolean): Promise<void>;
  pointer(x: number, y: number): void;
  kick(): void;
  dispose(): void;
  available: boolean;
}

export function initBadge(canvasParam: HTMLCanvasElement, base = "/ranks/"): BadgeController {
  let renderer: any = null;
  let scene: any = null;
  let cam: any = null;
  let pmrem: any = null;
  let mesh: any = null;
  let group: any = null;
  let keyLight: any = null;
  let rimLight: any = null;
  let rim2Light: any = null;
  let capMat: any = null;
  let sideMat: any = null;
  let loader: any = null;
  let cache: Partial<Record<string, Promise<{ m: any; n: any }>>> = {};
  let rk: string | null = null;
  let tier = 1;
  let rm = false;
  let t0 = 0;
  let started = false;
  let token = 0;
  let raf = 0;
  let tx = 0, ty = 0, px = 0, py = 0;
  let available = true;
  let disposed = false;
  let visibilityHandler: (() => void) | null = null;

  // Use a fresh canvas so context creation never collides with a previous
  // mount/dispose (React StrictMode, reopen). The original canvas is hidden.
  const parent = canvasParam.parentElement;
  const canvas = document.createElement('canvas');
  canvas.width = canvasParam.width || 150;
  canvas.height = canvasParam.height || 150;
  canvas.style.width = '150px';
  canvas.style.height = '150px';
  canvas.style.display = 'block';
  if (parent) {
    parent.insertBefore(canvas, canvasParam);
    canvasParam.style.display = 'none';
  }

  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true });
  } catch (e) {
    available = false;
    return makeFallback(canvas);
  }

  try {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(canvas.clientWidth || 150, canvas.clientHeight || 150, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
  } catch (e) {
    available = false;
    try { renderer.dispose(); } catch {}
    return makeFallback(canvas);
  }

  if (!renderer.getContext()) {
    available = false;
    try { renderer.dispose(); } catch {}
    return makeFallback(canvas);
  }

  canvas.addEventListener("webglcontextlost", (ev) => {
    ev.preventDefault();
    available = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  });
  canvas.addEventListener("webglcontextrestored", () => {
    available = true;
  });

  canvas.addEventListener("webglcontextlost", (ev) => {
    ev.preventDefault();
    available = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  });
  canvas.addEventListener("webglcontextrestored", () => {
    available = true;
  });

  // Heavy init
  try {
    scene = new THREE.Scene();
    pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    cam = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
    cam.position.set(0, 0, 2.78);

    scene.add(new THREE.AmbientLight(0xffffff, 0.3));
    keyLight = new THREE.DirectionalLight(0xffffff, 1.6); keyLight.position.set(-1.6, 2.2, 3); scene.add(keyLight);
    rimLight = new THREE.DirectionalLight(0x38c0ff, 2.4); rimLight.position.set(2.6, -0.6, -1.2); scene.add(rimLight);
    const rim2 = new THREE.DirectionalLight(0xffffff, 0.9); rim2.position.set(2, 2, 1.5); scene.add(rim2);
    rim2Light = rim2;

    const g = new THREE.ExtrudeGeometry(hexShape(), {
      depth: DEPTH, bevelEnabled: true, bevelThickness: BT, bevelSize: BS, bevelOffset: -BS, bevelSegments: 3, curveSegments: 1,
    });
    g.translate(0, 0, -(DEPTH) / 2);
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (z > 0) uv.setXY(i, x + 0.5, (y + HH / 2) / HH);
      else uv.setXY(i, 0.035, 0.5);
    }

    capMat = new THREE.MeshPhysicalMaterial({
      roughness: 0.36, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.12,
      emissive: 0xffffff, emissiveIntensity: 0.1, envMapIntensity: 0.28, normalScale: new THREE.Vector2(0.6, 0.6),
    });
    sideMat = new THREE.MeshPhysicalMaterial({ color: 0x888888, metalness: 0.8, roughness: 0.24, clearcoat: 0.7, clearcoatRoughness: 0.2, envMapIntensity: 1.2 });

    mesh = new THREE.Mesh(g, [capMat, sideMat]);
    group = new THREE.Group(); group.add(mesh); scene.add(group);

    loader = new THREE.TextureLoader();
  } catch (e) {
    available = false;
    try { renderer?.dispose?.(); } catch {}
    try { pmrem?.dispose?.(); } catch {}
    return makeFallback(canvas);
  }

  function render1() {
    if (disposed || !available) return;
    const t = started ? (performance.now() - t0) / 1000 : 0;
    const p = pose(t);
    px += (tx - px) * 0.12; py += (ty - py) * 0.12;
    mesh.rotation.set(rad(p.rx), rad(p.ry), 0);
    mesh.scale.setScalar(p.sc);
    group.position.y = p.by;
    group.rotation.set(rm ? 0 : -py * 0.2, rm ? 0 : px * 0.28, 0);
    keyLight.position.x = -1.6 + 0.5 * Math.sin(t * 0.9);
    try { renderer.render(scene, cam); } catch { available = false; }
  }

  function loop() {
    raf = 0;
    if (disposed || document.hidden) return;
    render1();
    const idleStill = rm && Math.abs(tx - px) < 0.002 && Math.abs(ty - py) < 0.002;
    if (!idleStill && available) raf = requestAnimationFrame(loop);
  }

  function kick() {
    if (disposed || raf || !available) return;
    raf = requestAnimationFrame(loop);
  }

  function pose(t: number) {
    let ry = -18, rx = 8, sc = 1, by = 0;
    if (rm) return { ry, rx, sc, by };
    const T = 2 * Math.PI;
    if (tier === 1) {
      const t0v = 0.15, d = 0.8;
      if (t < t0v) { ry = -90; sc = 0.6; }
      else if (t < t0v + d) { const k = easeOut((t - t0v) / d); ry = -90 + 72 * k; sc = 0.6 + 0.4 * k; }
      else { const s = t - t0v - d; ry = -18 + 22 * (0.5 - 0.5 * Math.cos(T * s / 7)); }
    } else if (tier === 2 || tier === 3) {
      const t0v = 0.15, d = 1.05;
      if (t < t0v) { ry = -360; sc = 0.5; }
      else if (t < t0v + d) { const k = easeOut((t - t0v) / d); ry = -360 + 342 * k; sc = 0.5 + 0.5 * k + 0.09 * Math.sin(Math.PI * k); }
      else { const s = t - t0v - d; ry = -18 + 36 * (0.5 - 0.5 * Math.cos(T * s / 6)); }
    } else {
      const t0v = 0.15, d = 1.3;
      if (t < t0v) { ry = -720; sc = 0.3; rx = 14; }
      else if (t < t0v + d) { const k = easeOut((t - t0v) / d); ry = -720 + 720 * k; sc = 0.3 + 0.7 * k + 0.13 * Math.sin(Math.PI * k); rx = 14 - 4 * k; }
      else {
        const s = t - t0v - d; rx = 10; by = 0.03 * Math.sin(T * s / 3.2);
        ry = tier === 4 ? 30 * Math.sin(T * s / 5) : (s / 9 * 360) % 360;
      }
    }
    return { ry, rx, sc, by };
  }

  function load(key: string) {
    if (cache[key]) return cache[key]!;
    const L = (url: string, srgb: boolean) => new Promise((res, rej) => {
      loader.load(url, (t: any) => {
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 8; res(t);
      }, undefined, rej);
    });
    const p = Promise.all([L(base + key + ".webp", true), L(base + key + "_n.webp", false)]).then(([m, n]) => ({ m, n }));
    cache[key] = p;
    return p;
  }

  async function set(rank: RankLike, t: number, reducedMotion: boolean) {
    const key = rank.n.toLowerCase();
    rk = key; tier = t; rm = reducedMotion;
    const my = (token = (token || 0) + 1);
    let res: { m: any; n: any };
    try {
      res = await load(key);
    } catch {
      available = false;
      return;
    }
    if (my !== token || disposed) return;
    const c = capMat;
    c.map = res.m; c.emissiveMap = res.m; c.normalMap = res.n; c.needsUpdate = true;
    const e = EDGE[key] || [128, 128, 128];
    sideMat.color.setRGB(e[0] / 255 * 0.75, e[1] / 255 * 0.75, e[2] / 255 * 0.75, THREE.SRGBColorSpace);
    rimLight.color.set(rank.c);
    t0 = performance.now(); started = true;
    kick();
  }

  visibilityHandler = () => { if (!document.hidden) kick(); };
  document.addEventListener("visibilitychange", visibilityHandler);

  function dispose() {
    disposed = true;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (visibilityHandler) document.removeEventListener("visibilitychange", visibilityHandler);

    Object.values(cache).forEach((p) => {
      if (!p) return;
      p.then(({ m, n }) => { try { m?.dispose?.(); n?.dispose?.(); } catch {} }).catch(() => {});
    });
    cache = {};
    try { mesh?.geometry?.dispose?.(); } catch {}
    try { capMat?.dispose?.(); sideMat?.dispose?.(); } catch {}
    try { pmrem?.dispose?.(); } catch {}
    try { renderer?.dispose?.(); } catch {}
    try { renderer?.forceContextLoss?.(); } catch {}
    try { canvas.remove(); } catch {}
  }

  function pointer(x: number, y: number) { tx = x; ty = y; kick(); }

  return {
    get available() { return available; },
    set,
    pointer,
    kick,
    dispose,
  };
}

function makeFallback(canvas: HTMLCanvasElement): BadgeController {
  return {
    get available() { return false; },
    async set() {},
    pointer() {},
    kick() {},
    dispose() {},
  };
}

