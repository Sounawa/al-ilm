'use client';

// Vue 3D façon Trivial Pursuit. Le dessus du plateau est EXACTEMENT le dessin 2D
// (boardArt.ts rendu dans une texture, sans tone mapping) : mêmes cases, mêmes couleurs.
// Par-dessus : pions-camemberts (6 emplacements qui se remplissent), parts en attente
// dans les triangles, cases atteignables qui brillent (clic direct), dé lancé sur le plateau.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CATEGORY_COLORS, Player } from './types';
import {
  BOARD_CENTER, BOARD_SIZE, HUB, HUB_RADIUS, SECTOR_CATS, nodeById, pawnPos, polar,
  RIM_INNER, RIM_OUTER, SPOKE_CELLS, SPOKE_WIDTH,
} from './board';
import { boardSvgString } from './boardArt';
import { cellBadge } from './cellBadge';
import type { PickTarget } from './Board2D';

export interface DiceState { value: number; nonce: number; settled: boolean }

interface Props {
  players: Player[];
  currentPlayer: number;
  /** Vue 3D allégée : pixelRatio 1, sans ombres — mobiles et tablettes anciennes. */
  perf?: boolean;
  targets?: PickTarget[] | null;
  onPick?: (id: number) => void;
  dice?: DiceState | null;
  /** Le navigateur a perdu le contexte WebGL (mémoire) : on bascule en 2D au lieu de planter. */
  onContextLost?: () => void;
  /** 1er du classement : couronne dorée au-dessus de son pion, qui vole vers le nouveau 1er. */
  crownId?: number | null;
}

// 640 px du dessin = 10 unités de scène
const U = 1 / 64;
const BOARD_W = BOARD_SIZE * U;
const TOP = 0.16; // hauteur du dessus du plateau
const toWorld = (x: number, y: number, h = TOP) => new THREE.Vector3((x - BOARD_CENTER) * U, h, (y - BOARD_CENTER) * U);

/** Part de camembert extrudée, à plat. Angle 0 = « haut » du plateau (-z), sens horaire vu du dessus. */
function wedgeGeo(rIn: number, rOut: number, a0: number, a1: number, depth: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  // forme dans le plan (x, y) puis rotateX(-90°) : y forme → -z scène. On veut z scène = -cos(a)·r.
  const P = (r: number, a: number) => {
    const rad = (a * Math.PI) / 180;
    return new THREE.Vector2(r * Math.sin(rad), r * Math.cos(rad));
  };
  const steps = 10;
  const p0 = P(rIn, a0);
  shape.moveTo(p0.x, p0.y);
  for (let i = 0; i <= steps; i++) { const p = P(rOut, a0 + ((a1 - a0) * i) / steps); shape.lineTo(p.x, p.y); }
  if (rIn > 0) for (let i = steps; i >= 0; i--) { const p = P(rIn, a0 + ((a1 - a0) * i) / steps); shape.lineTo(p.x, p.y); }
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: 8 });
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Centre d'une case en coordonnées SVG 640. */
function centerOf(id: number): { x: number; y: number } {
  const n = nodeById(id);
  return n ? polar(BOARD_CENTER, BOARD_CENTER, n.radius, n.angle) : { x: BOARD_CENTER, y: BOARD_CENTER };
}

/** Contour d'une case (coordonnées SVG) → forme plate posée sur le plateau. */
/** Contour d'une case, en coordonnées de forme (x, -y) autour du centre du plateau. */
function cellPts(id: number): THREE.Vector2[] {
  const c = BOARD_CENTER;
  const pts: { x: number; y: number }[] = [];
  if (id === HUB) {
    for (let i = 0; i < 48; i++) pts.push(polar(c, c, HUB_RADIUS - 2, (i * 360) / 48));
  } else {
    const n = nodeById(id)!;
    if (n.seg !== undefined || n.kind === 'head') {
      const a0 = n.angle - 7.2; const a1 = n.angle + 7.2;
      for (let i = 0; i <= 8; i++) pts.push(polar(c, c, RIM_OUTER - 3, a0 + ((a1 - a0) * i) / 8));
      for (let i = 8; i >= 0; i--) pts.push(polar(c, c, RIM_INNER + 3, a0 + ((a1 - a0) * i) / 8));
    } else {
      const len = (RIM_INNER - HUB_RADIUS) / SPOKE_CELLS;
      const r0 = n.radius - len / 2 + 3; const r1 = n.radius + len / 2 - 3; const w = SPOKE_WIDTH / 2 - 3;
      const rad = ((n.angle - 90) * Math.PI) / 180;
      const ux = Math.cos(rad); const uy = Math.sin(rad);
      for (const [r, o] of [[r0, -w], [r1, -w], [r1, w], [r0, w]]) pts.push({ x: c + ux * r - uy * o, y: c + uy * r + ux * o });
    }
  }
  return pts.map((p) => new THREE.Vector2((p.x - c) * U, -(p.y - c) * U));
}

function cellShapeGeo(id: number): THREE.BufferGeometry {
  // forme : (x, -y) puis rotateX(-90°) → scène (x, 0, y)
  const g = new THREE.ShapeGeometry(new THREE.Shape(cellPts(id)));
  g.rotateX(-Math.PI / 2);
  return g;
}

/** Pastille ronde (couleur du fromage + icône du type de case) toujours tournée vers la caméra. */
function badgeSprite(color: string, icon: string): THREE.Sprite {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d')!;
  g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2);
  g.fillStyle = color; g.fill();
  g.lineWidth = 10; g.strokeStyle = '#1E2340'; g.stroke();
  g.font = '900 64px system-ui, "Apple Color Emoji", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = '#1E2340';
  if (icon === '★') g.strokeText(icon, 64, 68);
  g.fillStyle = '#FFFFFF'; g.fillText(icon, 64, 68);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, toneMapped: false }));
  sp.scale.set(0.42, 0.42, 1);
  return sp;
}

/** Face de dé dessinée (points bleu nuit sur ivoire). */
function dieFaceTexture(n: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#FFFDF6'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#1E2340';
  const P: Record<number, [number, number][]> = {
    1: [[64, 64]], 2: [[36, 36], [92, 92]], 3: [[34, 34], [64, 64], [94, 94]],
    4: [[36, 36], [92, 36], [36, 92], [92, 92]], 5: [[34, 34], [94, 34], [64, 64], [34, 94], [94, 94]],
    6: [[36, 30], [92, 30], [36, 64], [92, 64], [36, 98], [92, 98]],
  };
  for (const [x, y] of P[n]) { g.beginPath(); g.arc(x, y, n === 1 ? 15 : 11, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ordre des faces d'une BoxGeometry : +x, -x, +y, -y, +z, -z
const FACE_VALUES = [2, 5, 1, 6, 3, 4];
// rotation qui amène la face « valeur » vers le haut (+y)
const FACE_UP: Record<number, THREE.Euler> = {
  1: new THREE.Euler(0, 0, 0), 6: new THREE.Euler(Math.PI, 0, 0),
  2: new THREE.Euler(0, 0, Math.PI / 2), 5: new THREE.Euler(0, 0, -Math.PI / 2),
  3: new THREE.Euler(-Math.PI / 2, 0, 0), 4: new THREE.Euler(Math.PI / 2, 0, 0),
};

interface TokenState {
  group: THREE.Group;
  bob: THREE.Group;
  wedgesGroup: THREE.Group;
  wedges: Map<string, THREE.Mesh>;
  halo: THREE.Mesh;
  target: THREE.Vector3;
}

interface DieAnim { t: number; from: THREE.Vector3; to: THREE.Vector3; qFinal: THREE.Quaternion; spin: THREE.Vector3 }

const ease = (t: number) => 1 - Math.pow(1 - t, 3);

function disposeMesh(m: THREE.Object3D) {
  m.traverse((o) => {
    const mesh = o as THREE.Mesh;
    mesh.geometry?.dispose();
    const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
    (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => { (x as THREE.MeshBasicMaterial).map?.dispose(); x.dispose(); });
  });
}

export default function Board3D({ players, currentPlayer, perf, targets, onPick, dice, onContextLost, crownId = null }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const tokensRef = useRef<Map<number, TokenState>>(new Map());
  const controlsRef = useRef<OrbitControls | null>(null);
  const bobRef = useRef(-1);
  const crownIdRef = useRef<number | null>(crownId);
  crownIdRef.current = crownId;
  const crownRef = useRef<{ mesh: THREE.Group | null; shown: boolean }>({ mesh: null, shown: false });
  const targetsGroupRef = useRef<THREE.Group | null>(null);
  const pickRef = useRef<{ targets: PickTarget[] | null | undefined; onPick?: (id: number) => void; from: number }>({ targets: null, from: HUB });
  const dieRef = useRef<{ mesh: THREE.Mesh | null; anim: DieAnim | null; nonce: number }>({ mesh: null, anim: null, nonce: -1 });
  const hoverGroupRef = useRef<THREE.Group | null>(null);
  const hoverResetRef = useRef<() => void>(() => {});
  const dropsRef = useRef<{ mesh: THREE.Mesh; t: number }[]>([]);
  const lostRef = useRef(onContextLost);
  const [ready, setReady] = useState(0);
  const [spin, setSpin] = useState(false);
  const [lost, setLost] = useState(false);

  useEffect(() => {
    pickRef.current = { targets, onPick, from: players[currentPlayer]?.position ?? HUB };
    lostRef.current = onContextLost;
  });

  useEffect(() => { if (controlsRef.current) controlsRef.current.autoRotate = spin; }, [spin]);

  // ── scène : créée une seule fois ──
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: !perf, alpha: true, powerPreference: perf ? 'low-power' : 'default' });
    } catch {
      // WebGL indisponible : on ne plante pas, on demande la 2D
      queueMicrotask(() => { setLost(true); lostRef.current?.(); });
      return;
    }
    renderer.setPixelRatio(perf ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping; // couleurs identiques à la 2D
    renderer.shadowMap.enabled = !perf;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    mount.appendChild(renderer.domElement);

    const canvas = renderer.domElement;
    const onLost = (e: Event) => { e.preventDefault(); setLost(true); lostRef.current?.(); };
    canvas.addEventListener('webglcontextlost', onLost);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(38, mount.clientWidth / Math.max(1, mount.clientHeight), 0.1, 100);
    const camEnd = new THREE.Vector3(0, 11.6, 8.4);
    const camStart = new THREE.Vector3(0, 15, 13);
    camera.position.copy(camStart);
    camera.lookAt(0, 0, 0);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 7;
    controls.maxDistance = 22;
    controls.maxPolarAngle = Math.PI * 0.44;
    controls.enablePan = false;
    controls.autoRotateSpeed = 0.6;
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight('#FFFFFF', '#9FB6C8', 1.7));
    const sun = new THREE.DirectionalLight('#FFFFFF', 1.5);
    sun.position.set(4, 12, 6);
    sun.castShadow = !perf;
    sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -6; sc.right = 6; sc.top = 6; sc.bottom = -6;
    sun.shadow.bias = -0.0008;
    scene.add(sun);

    // plateau : boîte aux coins arrondis + dessus = dessin 2D
    const base = new THREE.Mesh(
      new RoundedBoxGeometry(BOARD_W + 0.12, 0.3, BOARD_W + 0.12, 4, 0.08),
      new THREE.MeshStandardMaterial({ color: '#3FA9DA', roughness: 0.6 }),
    );
    base.position.y = TOP - 0.16;
    scene.add(base);
    const texCanvas = document.createElement('canvas');
    const TEX = perf ? 1024 : 2048;
    texCanvas.width = texCanvas.height = TEX;
    const ctx = texCanvas.getContext('2d')!;
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, TEX, TEX);
    const topTex = new THREE.CanvasTexture(texCanvas);
    topTex.colorSpace = THREE.SRGBColorSpace;
    topTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    const img = new Image();
    img.onload = () => { ctx.drawImage(img, 0, 0, TEX, TEX); topTex.needsUpdate = true; };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(boardSvgString({ standalone: true }));
    const top = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W, BOARD_W), new THREE.MeshBasicMaterial({ map: topTex, toneMapped: false }));
    top.rotation.x = -Math.PI / 2;
    top.position.y = TOP + 0.001;
    scene.add(top);
    const shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_W, BOARD_W), new THREE.ShadowMaterial({ opacity: 0.28 }));
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = TOP + 0.003;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    // parts en attente, posées dans l'emplacement de chaque triangle (pointe vers le centre)
    SECTOR_CATS.forEach((cat, s) => {
      const a = s * 60 + 30;
      // pointe (origine locale) côté centre, corps vers l'extérieur
      const w = new THREE.Mesh(
        wedgeGeo(0, 0.27, a - 30, a + 30, 0.1),
        new THREE.MeshStandardMaterial({ color: CATEGORY_COLORS[cat], roughness: 0.35 }),
      );
      const tip = polar(BOARD_CENTER, BOARD_CENTER, HUB_RADIUS + 30 - 9, a);
      w.position.copy(toWorld(tip.x, tip.y, TOP + 0.005));
      w.castShadow = !perf;
      scene.add(w);
    });

    const targetsGroup = new THREE.Group();
    targetsGroupRef.current = targetsGroup;
    scene.add(targetsGroup);

    const dieMats = FACE_VALUES.map((v) => new THREE.MeshStandardMaterial({ map: dieFaceTexture(v), roughness: 0.35 }));
    const die = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.62, 0.62, 4, 0.1), dieMats);
    die.castShadow = !perf;
    die.visible = false;
    scene.add(die);
    dieRef.current.mesh = die;

    // couronne du 1er : bandeau doré + 5 pointes avec perles
    const crown = new THREE.Group();
    const gold = new THREE.MeshStandardMaterial({ color: '#FFC21A', metalness: 0.55, roughness: 0.28, emissive: '#7A5200', emissiveIntensity: 0.25 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 28, 1, true), gold);
    band.material.side = THREE.DoubleSide;
    crown.add(band);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 10), gold);
      spike.position.set(Math.cos(a) * 0.19, 0.12, Math.sin(a) * 0.19);
      crown.add(spike);
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), new THREE.MeshStandardMaterial({ color: k % 2 ? '#1E5FE6' : '#E8178A', roughness: 0.3 }));
      pearl.position.set(Math.cos(a) * 0.19, 0.21, Math.sin(a) * 0.19);
      crown.add(pearl);
    }
    crown.traverse((o) => { (o as THREE.Mesh).castShadow = !perf; });
    crown.visible = false;
    scene.add(crown);
    crownRef.current = { mesh: crown, shown: false };

    // clic : rayon vers le dessus du plateau → case la plus proche
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY }; };
    /** Case dorée la plus proche du pointeur (tolérant : un doigt n'est pas une souris). */
    const targetAt = (clientX: number, clientY: number): number | null => {
      const tg = pickRef.current.targets;
      if (!tg || !tg.length) return null;
      const r = canvas.getBoundingClientRect();
      ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      const hit = ray.intersectObject(top)[0];
      if (!hit) return null;
      const x = hit.point.x / U + BOARD_CENTER;
      const y = hit.point.z / U + BOARD_CENTER;
      let best: number | null = null; let bd = Infinity;
      for (const t of tg) {
        const c = centerOf(t.id);
        const d = Math.hypot(c.x - x, c.y - y);
        if (d < bd) { bd = d; best = t.id; }
      }
      return best !== null && bd < 62 ? best : null;
    };

    // survol : chemin en pointillés jusqu'à la case visée (comme en 2D)
    const hoverGroup = new THREE.Group();
    hoverGroupRef.current = hoverGroup;
    scene.add(hoverGroup);
    let hoverId: number | null = null;
    const drawHover = (id: number | null) => {
      if (id === hoverId) return;
      hoverId = id;
      for (let i = hoverGroup.children.length - 1; i >= 0; i--) { const m = hoverGroup.children[i]; hoverGroup.remove(m); disposeMesh(m); }
      canvas.style.cursor = id !== null ? 'pointer' : (pickRef.current.targets?.length ? 'crosshair' : 'grab');
      if (id === null) return;
      const t = pickRef.current.targets?.find((x) => x.id === id);
      if (!t) return;
      const pts = [pickRef.current.from, ...t.path].map((nid) => { const c = centerOf(nid); return toWorld(c.x, c.y, TOP + 0.05); });
      // tirets en volume (une THREE.Line ne fait qu'1 px de large en WebGL : invisible)
      const dashLen = 0.16, gap = 0.1;
      const dashMat = new THREE.MeshBasicMaterial({ color: '#FFD200', toneMapped: false });
      const edgeMat = new THREE.MeshBasicMaterial({ color: '#1a1206', toneMapped: false });
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const seg = b.clone().sub(a);
        const len = seg.length();
        if (len < 1e-4) continue;
        const dir = seg.clone().normalize();
        const ang = Math.atan2(dir.x, dir.z);
        for (let s = 0.12; s + dashLen <= len - 0.08; s += dashLen + gap) {
          const mid = a.clone().addScaledVector(dir, s + dashLen / 2);
          const edge = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, dashLen + 0.04), edgeMat);
          edge.position.copy(mid); edge.rotation.y = ang; hoverGroup.add(edge);
          const dash = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.045, dashLen), dashMat);
          dash.position.copy(mid); dash.rotation.y = ang; hoverGroup.add(dash);
        }
      }
      const dotGeo = new THREE.SphereGeometry(0.075, 12, 10);
      pts.slice(1, -1).forEach((p) => {
        const dot = new THREE.Mesh(dotGeo.clone(), new THREE.MeshBasicMaterial({ color: '#FFD200', toneMapped: false }));
        dot.position.copy(p);
        hoverGroup.add(dot);
      });
      // case visée : anneau doré plus marqué
      // case visée : elle se teinte de la couleur de son fromage
      const ring = new THREE.Mesh(cellShapeGeo(id), new THREE.MeshBasicMaterial({ color: cellBadge(id).color, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }));
      ring.position.y = TOP + 0.008;
      hoverGroup.add(ring);
    };
    hoverResetRef.current = () => drawHover(null);
    const onMove = (e: PointerEvent) => { if (e.buttons === 0) drawHover(targetAt(e.clientX, e.clientY)); };
    const onLeave = () => drawHover(null);

    const onUp = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) { down = null; return; } // c'était une rotation
      down = null;
      const pick = pickRef.current.onPick;
      if (!pick) return;
      const id = targetAt(e.clientX, e.clientY);
      if (id === null) return;
      // au doigt (pas de survol) : le chemin s'affiche un instant avant de partir
      drawHover(id);
      pick(id);
    };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerleave', onLeave);

    let raf = 0;
    let last = performance.now();
    let introT = 0;
    const animate = () => {
      raf = requestAnimationFrame(animate);
      const now = performance.now();
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const el = now / 1000;
      if (introT < 1) {
        introT = Math.min(1, introT + dt / 1.4);
        camera.position.lerpVectors(camStart, camEnd, ease(introT));
        camera.lookAt(0, 0, 0);
      }
      for (const [id, t] of tokensRef.current.entries()) {
        const flat = new THREE.Vector3(t.group.position.x, t.target.y, t.group.position.z);
        const dist = flat.distanceTo(t.target);
        if (dist < 0.02) t.group.position.copy(t.target);
        else {
          flat.lerp(t.target, 0.14);
          t.group.position.set(flat.x, t.target.y + Math.min(0.45, dist * 0.45), flat.z); // petit saut
        }
        t.bob.position.y = id === bobRef.current && !perf ? 0.03 + Math.sin(el * 2.4) * 0.03 : 0;
        t.halo.rotation.z += dt * 1.2;
      }
      // couronne : suit le pion du 1er ; si le 1er change, elle s'envole en arc jusqu'au nouveau
      const cr = crownRef.current;
      if (cr.mesh) {
        const holder = crownIdRef.current === null ? undefined : tokensRef.current.get(crownIdRef.current);
        cr.mesh.visible = !!holder;
        if (!holder) cr.shown = false;
        else {
          const k = holder.group.scale.x;
          const target = holder.group.position.clone();
          target.y += 0.5 * k;
          cr.mesh.scale.setScalar(k);
          if (!cr.shown) { cr.mesh.position.copy(target); cr.shown = true; }
          const flat = new THREE.Vector3(cr.mesh.position.x, 0, cr.mesh.position.z);
          const tf = new THREE.Vector3(target.x, 0, target.z);
          const dist = flat.distanceTo(tf);
          if (dist < 0.01) cr.mesh.position.set(target.x, target.y + Math.sin(el * 2.2) * 0.03, target.z);
          else {
            flat.lerp(tf, Math.min(1, dt * 3.2));
            cr.mesh.position.set(flat.x, target.y + Math.min(1.4, dist * 0.55), flat.z);
          }
          cr.mesh.rotation.y += dt * (dist > 0.05 ? 6 : 1.2);
        }
      }
      // parts qui tombent dans le camembert
      dropsRef.current = dropsRef.current.filter((d) => {
        d.t = Math.min(1, d.t + dt / 0.8);
        const k = d.t;
        const h = k < 0.7 ? 1 - ease(k / 0.7) : Math.sin(((k - 0.7) / 0.3) * Math.PI) * 0.12;
        d.mesh.position.y = h * 1.2;
        d.mesh.scale.setScalar(0.6 + 0.4 * Math.min(1, k * 1.6));
        return d.t < 1;
      });
      const tg = targetsGroupRef.current;
      if (tg) tg.children.forEach((m, i) => {
        if (m.userData.kind === 'glow') ((m as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 0.1 + 0.1 * Math.sin(el * 5 + i);
        if (m.userData.kind === 'arrow') { m.position.y = m.userData.baseY + Math.sin(el * 4 + i) * 0.08; m.rotation.y += dt * 2; }
        if (m.userData.kind === 'arrow-tag') m.position.y = m.userData.baseY + Math.sin(el * 4 + i - 1) * 0.08;
      });
      const d = dieRef.current;
      if (d.anim && d.mesh) {
        const a = d.anim;
        a.t = Math.min(1, a.t + dt / 1.15);
        const k = a.t;
        const p = new THREE.Vector3().lerpVectors(a.from, a.to, ease(k));
        p.y = a.to.y + Math.abs(Math.sin(k * Math.PI * 3)) * (1 - k) * 1.4;
        d.mesh.position.copy(p);
        const rem = 1 - ease(k);
        d.mesh.quaternion.copy(a.qFinal).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(a.spin.x * rem, a.spin.y * rem, a.spin.z * rem)));
        if (k >= 1) { d.mesh.quaternion.copy(a.qFinal); d.anim = null; }
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();
    setReady((r) => r + 1);

    const ro = new ResizeObserver(() => {
      camera.aspect = mount.clientWidth / Math.max(1, mount.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    });
    ro.observe(mount);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      controls.dispose();
      disposeMesh(scene);
      renderer.dispose();
      if (canvas.parentElement === mount) mount.removeChild(canvas);
      tokensRef.current.clear();
      dropsRef.current = [];
      dieRef.current = { mesh: null, anim: null, nonce: -1 };
      sceneRef.current = null;
      controlsRef.current = null;
      targetsGroupRef.current = null;
    };
  }, [perf]);

  // ── pions-camemberts ──
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const map = tokensRef.current;
    const cur = players[currentPlayer];
    bobRef.current = cur ? cur.id : -1;
    players.forEach((pl) => {
      let t = map.get(pl.id);
      if (!t) {
        const group = new THREE.Group();
        const bob = new THREE.Group();
        group.add(bob);
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.34, 0.36, 0.2, 36),
          new THREE.MeshStandardMaterial({ color: pl.color, roughness: 0.35 }),
        );
        body.position.y = 0.1;
        body.castShadow = true;
        bob.add(body);
        // 6 emplacements vides (creux sombres), dans l'ordre des triangles du plateau
        SECTOR_CATS.forEach((_, s) => {
          const slot = new THREE.Mesh(wedgeGeo(0.04, 0.28, s * 60 + 4, s * 60 + 56, 0.012), new THREE.MeshStandardMaterial({ color: '#1C2640', roughness: 0.9 }));
          slot.position.y = 0.19;
          bob.add(slot);
        });
        const wedgesGroup = new THREE.Group();
        wedgesGroup.position.y = 0.2;
        bob.add(wedgesGroup);
        const halo = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.03, 8, 40, Math.PI * 1.6), new THREE.MeshBasicMaterial({ color: '#FFD200' }));
        halo.rotation.x = Math.PI / 2;
        halo.position.y = 0.04;
        group.add(halo);
        scene.add(group);
        const p0 = pawnPos(pl.position, 0, 1);
        group.position.copy(toWorld(p0.x, p0.y, TOP + 0.005));
        t = { group, bob, wedgesGroup, wedges: new Map(), halo, target: group.position.clone() };
        map.set(pl.id, t);
        // parts déjà gagnées (reprise de partie) : posées directement, sans animation
        SECTOR_CATS.forEach((c, s) => {
          if (!pl.parts[c]) return;
          const w = new THREE.Mesh(wedgeGeo(0.04, 0.29, s * 60 + 4, s * 60 + 56, 0.09), new THREE.MeshStandardMaterial({ color: CATEGORY_COLORS[c], roughness: 0.3 }));
          t!.wedgesGroup.add(w);
          t!.wedges.set(c, w);
        });
      }
      t.halo.visible = pl.id === cur?.id;
      SECTOR_CATS.forEach((c, s) => {
        const has = !!pl.parts[c];
        const mesh = t!.wedges.get(c);
        if (has && !mesh) {
          const w = new THREE.Mesh(wedgeGeo(0.04, 0.29, s * 60 + 4, s * 60 + 56, 0.09), new THREE.MeshStandardMaterial({ color: CATEGORY_COLORS[c], roughness: 0.3 }));
          w.castShadow = true;
          t!.wedgesGroup.add(w);
          t!.wedges.set(c, w);
          dropsRef.current.push({ mesh: w, t: 0 });
        } else if (!has && mesh) {
          t!.wedgesGroup.remove(mesh);
          disposeMesh(mesh);
          t!.wedges.delete(c);
        }
      });
    });
    for (const [id, t] of map.entries()) {
      if (!players.some((p) => p.id === id)) { scene.remove(t.group); disposeMesh(t.group); map.delete(id); }
    }
    for (const pl of players) {
      const t = map.get(pl.id)!;
      const same = players.filter((o) => o.position === pl.position);
      const rank = same.findIndex((o) => o.id === pl.id);
      const p = pawnPos(pl.position, rank, same.length);
      t.target.copy(toWorld(p.x, p.y, TOP + 0.005));
      t.group.scale.setScalar(same.length > 5 ? 0.6 : same.length > 2 ? 0.75 : 1);
    }
  }, [players, currentPlayer, ready]);

  // ── cases atteignables : halo doré + flèche qui rebondit ──
  useEffect(() => {
    const g = targetsGroupRef.current;
    if (!g) return;
    for (let i = g.children.length - 1; i >= 0; i--) { const m = g.children[i]; g.remove(m); disposeMesh(m); }
    hoverResetRef.current();
    if (!targets || !targets.length) return;
    // comme en 2D : le plateau s'assombrit, seules les cases possibles restent lumineuses
    // … mais les cases possibles sont des « trous » dans le voile : elles gardent leurs vraies couleurs
    const hw = BOARD_W / 2;
    const veil = new THREE.Shape([new THREE.Vector2(-hw, -hw), new THREE.Vector2(hw, -hw), new THREE.Vector2(hw, hw), new THREE.Vector2(-hw, hw)]);
    targets.forEach((t) => veil.holes.push(new THREE.Path(cellPts(t.id))));
    const veilGeo = new THREE.ShapeGeometry(veil);
    veilGeo.rotateX(-Math.PI / 2);
    const dim = new THREE.Mesh(veilGeo, new THREE.MeshBasicMaterial({ color: '#0B1220', transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false }));
    dim.position.y = TOP + 0.004;
    g.add(dim);
    targets.forEach((t) => {
      // léger voile clair qui pulse + contour jaune : la couleur de la case reste lisible
      const glow = new THREE.Mesh(cellShapeGeo(t.id), new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false }));
      const edgePts = cellPts(t.id).map((v) => new THREE.Vector3(v.x, 0, -v.y));
      const badge = cellBadge(t.id);
      const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(edgePts), new THREE.LineBasicMaterial({ color: badge.color, toneMapped: false }));
      edge.position.y = TOP + 0.008;
      g.add(edge);
      glow.position.y = TOP + 0.006;
      glow.userData.kind = 'glow';
      g.add(glow);
      const n = nodeById(t.id);
      const c = n ? polar(BOARD_CENTER, BOARD_CENTER, n.radius, n.angle) : { x: BOARD_CENTER, y: BOARD_CENTER };
      // losange volant à la couleur du fromage de la case, avec le type de case au-dessus
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.46, 4), new THREE.MeshStandardMaterial({ color: badge.color, emissive: badge.color, emissiveIntensity: 0.45 }));
      arrow.rotation.x = Math.PI; // pointe vers le bas
      arrow.castShadow = true;
      const p = toWorld(c.x, c.y, TOP + 0.85);
      arrow.position.copy(p);
      arrow.userData = { kind: 'arrow', baseY: p.y };
      g.add(arrow);
      if (badge.icon) {
        const tag = badgeSprite(badge.color, badge.icon);
        tag.position.set(p.x, p.y + 0.42, p.z);
        tag.userData = { kind: 'arrow-tag', baseY: p.y + 0.42 };
        g.add(tag);
      }
    });
  }, [targets, ready]);

  // ── dé lancé sur le plateau, il s'arrête sur la bonne face ──
  useEffect(() => {
    const d = dieRef.current;
    if (!d.mesh) return;
    if (!dice) { d.mesh.visible = false; d.anim = null; d.nonce = -1; return; }
    if (dice.nonce === d.nonce) return;
    d.nonce = dice.nonce;
    d.mesh.visible = true;
    const side = Math.random() < 0.5 ? -1 : 1;
    const from = new THREE.Vector3(side * 5.6, TOP + 1.8, 4.8);
    const to = new THREE.Vector3(side * 2.7 + (Math.random() - 0.5) * 0.5, TOP + 0.31, 2.8 + (Math.random() - 0.5) * 0.4);
    const qFinal = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 0.8)
      .multiply(new THREE.Quaternion().setFromEuler(FACE_UP[dice.value]));
    const spin = new THREE.Vector3(Math.PI * 2 * 3, Math.PI * 2, Math.PI * 4);
    d.anim = { t: 0, from, to, qFinal, spin };
  }, [dice, ready]);

  return (
    <div className="relative w-full mx-auto">
      <div
        ref={mountRef}
        className="w-full aspect-square max-h-[calc(100vh-100px)] rounded-[24px] overflow-hidden border-4 border-[#1E2340] shadow-[0_6px_0_#1E2340]"
        style={{ background: 'radial-gradient(circle at 50% 30%, #FFFFFF, #BFE7F8 45%, #7CC8EC)', cursor: targets?.length ? 'pointer' : 'grab' }}
        role="img"
        aria-label="Vue 3D du plateau Al-'Ilm façon Trivial Pursuit : glisser pour tourner, molette pour zoomer, toucher une case dorée pour s'y rendre"
      />
      {lost && (
        <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-[#FFF9EC]/95 text-center text-sm font-bold text-[#1E2340] p-6">
          La 3D a manqué de mémoire. La partie continue en 2D, rien n’est perdu.
        </div>
      )}
      <button
        onClick={() => setSpin((s) => !s)}
        aria-pressed={spin}
        className={`absolute top-3 right-3 jeu-btn px-3 py-1.5 text-xs min-h-[34px] ${spin ? 'bg-[#FFD200] text-[#1E2340]' : 'bg-white text-[#1E2340]'}`}
      >
        {spin ? 'Rotation auto : ON' : 'Rotation auto : OFF'}
      </button>
    </div>
  );
}
