// Dessin du plateau en SVG pur (chaîne de caractères) — SOURCE UNIQUE de la 2D et de la 3D.
// La vue 2D l'affiche tel quel ; la vue 3D le plaque en texture sur le plateau.
// Résultat : mêmes cases, mêmes couleurs, même dessin dans les deux vues.
import {
  BOARD_CENTER as C, BOARD_SIZE, GAP, HUB_RADIUS, NODES, RIM_INNER, RIM_OUTER, SECTOR_CATS,
  SPOKE_WIDTH, type BoardNode, annularSector, cellPath, polar,
} from './board';
import { CATEGORY_COLORS } from './types';

export const FRAME = '#8FD4F2';      // filet bleu clair entre les cases (comme le vrai plateau)
export const FRAME_DARK = '#3FA9DA';
export const INK = '#1E2340';
const FONT = "'Arial Rounded MT Bold','Nunito','Helvetica Neue',Arial,sans-serif";

export const CAT_LABELS: Record<string, string> = {
  coran: 'CORAN',
  sira: 'PROPHÈTES & SIRA',
  piliers: 'PILIERS & PRATIQUE',
  histoire: 'HISTOIRE & CIVILISATION',
  compagnons: 'COMPAGNONS & GRANDES FIGURES',
  croyance: 'CROYANCE & VALEURS',
};

// ─── utilitaires couleur ────────────────────────────────────────────────────
function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255; let g = (n >> 8) & 255; let b = n & 255;
  if (k < 0) { r *= 1 + k; g *= 1 + k; b *= 1 + k; } else { r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
  const h = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}
const f = (v: number) => v.toFixed(1);

// ─── part de fromage brillante (icône des cases) ─────────────────────────────
/** Part de camembert (secteur de 60°) vue de dessus : pointe vers le BAS en repère local,
 *  tournée de `rot` degrés. Pointe nette, croûte arrondie : on lit tout de suite où elle pointe. */
export function wedgeIcon(x: number, y: number, s: number, color: string, rot = 0, outline = '#FFFFFF'): string {
  const R = 1.75 * s; const ty = 0.82 * s; const ex = R * 0.5; const ey = ty - R * 0.866;
  const body = `M 0 ${f(ty)} L ${f(-ex)} ${f(ey)} A ${f(R)} ${f(R)} 0 0 1 ${f(ex)} ${f(ey)} Z`;
  const hl = `M ${f(-ex * 0.72)} ${f(ey + 0.2 * s)} A ${f(R * 0.86)} ${f(R * 0.86)} 0 0 1 ${f(ex * 0.72)} ${f(ey + 0.2 * s)}`;
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})">
<path d="${body}" transform="translate(${f(0.1 * s)} ${f(0.14 * s)})" fill="${shade(color, -0.35)}" stroke="${outline}" stroke-width="${f(s * 0.13)}" stroke-linejoin="round"/>
<path d="${body}" fill="${color}" stroke="${outline}" stroke-width="${f(s * 0.13)}" stroke-linejoin="round"/>
<path d="${hl}" fill="none" stroke="#FFFFFF" stroke-opacity="0.7" stroke-width="${f(s * 0.15)}" stroke-linecap="round"/>
<path d="M ${f(-0.3 * s)} ${f(ey + 0.55 * s)} L ${f(-0.06 * s)} ${f(ty - 0.35 * s)}" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="${f(s * 0.12)}" stroke-linecap="round"/>
</g>`;
}

/** Orientation lisible d'un texte posé sur une case à l'angle `a` (jamais à l'envers). */
const readable = (a: number) => (a > 90 && a < 270 ? a + 180 : a);

function dieIcon(x: number, y: number, s: number, rot: number): string {
  const pip = (px: number, py: number) => `<circle cx="${f(px * s)}" cy="${f(py * s)}" r="${f(s * 0.11)}" fill="${INK}"/>`;
  return `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(rot)})">
<rect x="${f(-s / 2)}" y="${f(-s / 2)}" width="${f(s)}" height="${f(s)}" rx="${f(s * 0.22)}" fill="#FFFFFF" stroke="${INK}" stroke-width="1.4"/>
${pip(-0.25, -0.25)}${pip(0, 0)}${pip(0.25, 0.25)}${pip(0.25, -0.25)}${pip(-0.25, 0.25)}</g>`;
}

function star(x: number, y: number, R: number, r: number, fill: string, stroke = INK): string {
  const pts: string[] = [];
  for (let k = 0; k < 10; k++) {
    const rad = k % 2 === 0 ? R : r;
    const a = (k * 36 - 90) * (Math.PI / 180);
    pts.push(`${f(x + rad * Math.cos(a))},${f(y + rad * Math.sin(a))}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="1" stroke-linejoin="round"/>`;
}

// ─── cases ──────────────────────────────────────────────────────────────────
function cellArt(n: BoardNode): string {
  const color = CATEGORY_COLORS[n.cat];
  const p = polar(C, C, n.radius, n.angle);
  const rot = readable(n.angle);
  const path = cellPath(n);
  const tip = n.angle; // la pointe de la part regarde le centre
  if (n.kind === 'head') {
    return `<path d="${path}" fill="${color}"/>
<path d="${path}" fill="url(#cellGloss)"/>
${wedgeIcon(p.x, p.y, 15, '#FFFFFF', tip, shade(color, -0.25))}`;
  }
  if (n.kind === 'duel') {
    // éclair + part de la couleur du duel (enjeu) au-dessus, « DUEL » en dessous
    return `<path d="${path}" fill="#FFFFFF"/>
<g transform="translate(${f(p.x)} ${f(p.y)}) rotate(${f(rot)})">
<path d="M -3 -24 L -10 -6 L -2 -6 L -6 8 L 8 -11 L 0 -11 L 4 -24 Z" fill="#FFC21A" stroke="${INK}" stroke-width="1.4" stroke-linejoin="round" transform="translate(-9 -6) scale(0.72)"/>
${wedgeIcon(10, -11, 8, color, 0)}
<text y="17" text-anchor="middle" font-family="${FONT}" font-weight="900" font-size="14" fill="#E8178A" stroke="#FFFFFF" stroke-width="0.6" paint-order="stroke" letter-spacing="0.5">DUEL</text>
</g>`;
  }
  if (n.kind === 'rollagain') {
    return `<path d="${path}" fill="#FFFFFF"/>
<g transform="translate(${f(p.x)} ${f(p.y)}) rotate(${f(rot)})">
<text y="-6" text-anchor="middle" font-family="${FONT}" font-weight="900" font-size="12" fill="#F7931E" stroke="${INK}" stroke-width="0.5" paint-order="stroke">REJOUE</text>
${dieIcon(0, 12, 16, 12)}
</g>`;
  }
  if (n.kind === 'avantage') {
    const sp = polar(C, C, n.radius + 20, n.angle);
    return `<path d="${path}" fill="#FFF4C7"/>
<path d="${cellPath(n, GAP / 2 + 3)}" fill="none" stroke="#E0A800" stroke-width="1.6" stroke-dasharray="4 3"/>
${wedgeIcon(p.x, p.y - 0, 12, color, tip)}
<g transform="translate(${f(sp.x)} ${f(sp.y)})">${star(0, 0, 7.5, 3.4, '#FFC21A')}</g>`;
  }
  // case couleur (anneau ou rayon) : fond blanc + part colorée brillante
  return `<path d="${path}" fill="#FFFFFF"/>${wedgeIcon(p.x, p.y, n.seg !== undefined ? 14 : 13, color, tip)}`;
}

// ─── mascottes (part de fromage avec visage, bras et jambes + objet du thème) ──
// Dessinées dans une boîte 120 x 120. Style maison (contour sombre + liseré blanc « sticker »).
const BODY = 'M60 14 C64 14 66 17 68 21 L96 84 C99 90 96 95 90 96 Q60 104 30 96 C24 95 21 90 24 84 L52 21 C54 17 56 14 60 14 Z';

function face(dx = 0, dy = 0): string {
  return `<ellipse cx="50" cy="62" rx="6" ry="7" fill="#FFFFFF" stroke="${INK}" stroke-width="2"/>
<ellipse cx="70" cy="62" rx="6" ry="7" fill="#FFFFFF" stroke="${INK}" stroke-width="2"/>
<circle cx="${50 + dx}" cy="${63 + dy}" r="3" fill="${INK}"/><circle cx="${70 + dx}" cy="${63 + dy}" r="3" fill="${INK}"/>
<circle cx="${51 + dx}" cy="${61.6 + dy}" r="1" fill="#FFFFFF"/><circle cx="${71 + dx}" cy="${61.6 + dy}" r="1" fill="#FFFFFF"/>
<circle cx="43" cy="74" r="3.6" fill="#FF6FA3" opacity="0.45"/><circle cx="77" cy="74" r="3.6" fill="#FF6FA3" opacity="0.45"/>
<path d="M53 75 Q60 82 67 75" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`;
}

function limb(x1: number, y1: number, x2: number, y2: number): string {
  return `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>`;
}
const hand = (x: number, y: number) => `<circle cx="${x}" cy="${y}" r="4.6" fill="#FFFFFF" stroke="${INK}" stroke-width="2"/>`;

function legs(color: string): string {
  const foot = shade(color, -0.25);
  return `${limb(48, 98, 46, 108)}${limb(72, 98, 74, 108)}
<ellipse cx="43" cy="110" rx="7" ry="4" fill="${foot}" stroke="${INK}" stroke-width="2"/>
<ellipse cx="77" cy="110" rx="7" ry="4" fill="${foot}" stroke="${INK}" stroke-width="2"/>`;
}

function body(color: string): string {
  return `<path d="${BODY}" transform="translate(5 -4)" fill="${shade(color, -0.3)}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
<path d="${BODY}" fill="${color}" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>
<path d="M53 27 L31 82" stroke="#FFFFFF" stroke-opacity="0.5" stroke-width="4" stroke-linecap="round"/>
<path d="M36 94 Q60 100 86 94" fill="none" stroke="${shade(color, -0.2)}" stroke-width="2.5" stroke-linecap="round"/>`;
}

/** Silhouette blanche (liseré « sticker ») sous toute la mascotte. */
const sticker = (extra: string) =>
  `<g fill="#FFFFFF" stroke="#FFFFFF" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"><path d="${BODY}" transform="translate(5 -4)"/><path d="${BODY}"/>${extra}</g>`;

function mascotInner(cat: string): string {
  const col = CATEGORY_COLORS[cat];
  switch (cat) {
    case 'coran': {
      // pupitre en bois (rahl) + mushaf ouvert ; regard posé sur la lecture
      return `${sticker('<path d="M30 80 L90 80 L84 118 L36 118 Z"/>')}
${legs(col)}${body(col)}${face(0, 2)}
${limb(30, 74, 40, 84)}${limb(90, 74, 80, 84)}
<path d="M40 100 L80 118" stroke="#8B4A1F" stroke-width="5" stroke-linecap="round"/><path d="M80 100 L40 118" stroke="#A65A26" stroke-width="5" stroke-linecap="round"/>
<path d="M34 82 L60 96 L86 82 L86 88 L60 102 L34 88 Z" fill="#B86A2E" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
<path d="M33 79 Q46 74 60 84 L60 92 Q46 83 33 87 Z" fill="#127A4A" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
<path d="M87 79 Q74 74 60 84 L60 92 Q74 83 87 87 Z" fill="#127A4A" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
<path d="M36 78 Q47 74 60 82 L60 89 Q47 80 36 84 Z" fill="#FFFBEF" stroke="${INK}" stroke-width="1.2"/>
<path d="M84 78 Q73 74 60 82 L60 89 Q73 80 84 84 Z" fill="#FFFBEF" stroke="${INK}" stroke-width="1.2"/>
<path d="M41 79 Q48 77 56 82 M41 82 Q48 80 56 85 M79 79 Q72 77 64 82 M79 82 Q72 80 64 85" stroke="#7A8AA8" stroke-width="0.9" fill="none"/>
${hand(41, 84)}${hand(79, 84)}`;
    }
    case 'sira': {
      // carte de l'Hégire (La Mecque → Médine) + bâton de voyageur
      return `${sticker('<rect x="2" y="50" width="40" height="32" transform="rotate(-8 22 66)"/><path d="M100 30 L106 112"/>')}
${legs(col)}${body(col)}${face(-2, 0)}
${limb(90, 70, 101, 62)}${limb(30, 72, 24, 76)}
<path d="M100 30 L106 112" stroke="#8B4A1F" stroke-width="4.5" stroke-linecap="round"/>
<path d="M98 30 Q100 22 106 26" stroke="#8B4A1F" stroke-width="4.5" fill="none" stroke-linecap="round"/>
<g transform="rotate(-8 22 66)">
<rect x="3" y="51" width="38" height="30" rx="2" fill="#F6E7C1" stroke="${INK}" stroke-width="2"/>
<path d="M14 51 L14 81 M28 51 L28 81" stroke="#D9C38E" stroke-width="1"/>
<rect x="7" y="68" width="7" height="7" fill="#1E2340"/><rect x="7" y="70" width="7" height="1.6" fill="#E0B04A"/>
<path d="M30 66 A5 5 0 0 1 40 66 Z" fill="#1FA34A" stroke="${INK}" stroke-width="1"/><rect x="31" y="66" width="8" height="4" fill="#F2F2F2" stroke="${INK}" stroke-width="0.8"/>
<path d="M14 70 Q22 58 31 64" fill="none" stroke="#E8178A" stroke-width="1.8" stroke-dasharray="2.5 2"/>
</g>
${hand(101, 62)}${hand(24, 76)}`;
    }
    case 'piliers': {
      // tapis de prière (pieds nus) + chapelet (misbaha) dans les mains
      const beads = Array.from({ length: 11 }, (_, k) => {
        const a = (k / 11) * Math.PI * 2;
        return `<circle cx="${f(60 + 8 * Math.cos(a))}" cy="${f(90 + 6 * Math.sin(a))}" r="2" fill="#7A3B12" stroke="${INK}" stroke-width="0.6"/>`;
      }).join('');
      return `${sticker('<path d="M16 102 L104 102 L112 119 L8 119 Z"/>')}
<path d="M16 102 L104 102 L112 119 L8 119 Z" fill="#B3122E" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
<path d="M22 105 L98 105 L104 116 L16 116 Z" fill="none" stroke="#F3C44E" stroke-width="1.4"/>
<path d="M48 116 L48 110 Q60 102 72 110 L72 116" fill="none" stroke="#F3C44E" stroke-width="1.4"/>
<path d="M8 119 L4 122 M18 119 L15 122 M28 119 L26 122 M92 119 L94 122 M102 119 L105 122 M112 119 L116 122" stroke="#F3C44E" stroke-width="1.2"/>
${legs(col)}${body(col)}${face(0, 1)}
${limb(30, 72, 52, 88)}${limb(90, 72, 68, 88)}
${beads}<path d="M60 96 L60 103" stroke="#7A3B12" stroke-width="2"/><circle cx="60" cy="104" r="2.2" fill="#F3C44E" stroke="${INK}" stroke-width="0.6"/>
${hand(53, 88)}${hand(67, 88)}`;
    }
    case 'histoire': {
      // astrolabe brandi (âge d'or des sciences)
      return `${sticker('<circle cx="100" cy="42" r="17"/>')}
${legs(col)}${body(col)}${face(2, -1)}
${limb(90, 68, 98, 58)}${limb(30, 72, 20, 64)}
<circle cx="100" cy="42" r="15" fill="#E7B649" stroke="${INK}" stroke-width="2.2"/>
<circle cx="100" cy="42" r="10.5" fill="#F7D57A" stroke="#9C6B14" stroke-width="1.3"/>
<path d="M100 31.5 L100 52.5 M89.5 42 L110.5 42 M92.6 34.6 L107.4 49.4 M107.4 34.6 L92.6 49.4" stroke="#9C6B14" stroke-width="1"/>
<path d="M94 46 L106 37" stroke="${INK}" stroke-width="2" stroke-linecap="round"/><circle cx="100" cy="42" r="1.8" fill="${INK}"/>
<circle cx="100" cy="24" r="3.2" fill="none" stroke="${INK}" stroke-width="2"/>
${hand(98, 58)}${hand(20, 64)}`;
    }
    case 'compagnons': {
      // rouleau (parchemin) + calame et encrier
      return `${sticker('<rect x="2" y="44" width="28" height="42"/><circle cx="100" cy="106" r="9"/>')}
${legs(col)}${body(col)}${face(-2, 1)}
${limb(30, 70, 22, 66)}${limb(90, 72, 100, 78)}
<rect x="5" y="48" width="22" height="34" fill="#F6E7C1" stroke="${INK}" stroke-width="1.8"/>
<rect x="2" y="44" width="28" height="6" rx="3" fill="#D9B26A" stroke="${INK}" stroke-width="1.6"/>
<rect x="2" y="80" width="28" height="6" rx="3" fill="#D9B26A" stroke="${INK}" stroke-width="1.6"/>
<path d="M9 56 Q14 53 19 56 T 23 56 M9 63 Q13 60 17 63 T 23 62 M9 70 Q15 67 20 70" fill="none" stroke="#1E2340" stroke-width="1.3" stroke-linecap="round"/>
<path d="M98 80 L110 58" stroke="#8B4A1F" stroke-width="3" stroke-linecap="round"/><path d="M110 58 L112 53" stroke="${INK}" stroke-width="1.6"/>
<path d="M93 102 Q93 112 100 112 Q107 112 107 102 Z" fill="#2A2F55" stroke="${INK}" stroke-width="1.6"/><rect x="95" y="98" width="10" height="5" rx="1.5" fill="#E7B649" stroke="${INK}" stroke-width="1.2"/>
${hand(22, 66)}${hand(100, 78)}`;
    }
    case 'croyance':
    default: {
      // lanterne (fanous) qui éclaire : la lumière de la foi
      return `<circle cx="100" cy="44" r="26" fill="url(#lanternGlow)"/>
${sticker('<path d="M92 34 L108 34 L112 54 L88 54 Z"/>')}
${legs(col)}${body(col)}${face(2, -1)}
${limb(90, 70, 99, 60)}${limb(30, 72, 24, 80)}
<path d="M100 20 L100 27" stroke="${INK}" stroke-width="2"/><circle cx="100" cy="18" r="2.6" fill="none" stroke="${INK}" stroke-width="1.8"/>
<path d="M92 33 Q100 24 108 33 Z" fill="#E7B649" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
<path d="M91 34 L109 34 L112 52 L88 52 Z" fill="#FFD95A" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>
<path d="M97 34 L96 52 M103 34 L104 52" stroke="#C98A16" stroke-width="1.2"/>
<path d="M88 52 L112 52 L106 58 L94 58 Z" fill="#E7B649" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
<ellipse cx="100" cy="44" rx="3" ry="5" fill="#FFFFFF" opacity="0.85"/>
${hand(99, 60)}${hand(24, 80)}`;
    }
  }
}

export function mascotSvg(cat: string, cx: number, cy: number, size: number): string {
  const k = size / 120;
  return `<g transform="translate(${f(cx - 60 * k)} ${f(cy - 60 * k)}) scale(${k.toFixed(4)})">${mascotInner(cat)}</g>`;
}

// ─── secteurs : couleur, motif, étiquette, mascotte, emplacement du fromage ───
function sectorArt(s: number): string {
  const cat = SECTOR_CATS[s];
  const col = CATEGORY_COLORS[cat];
  const a0 = s * 60; const a1 = a0 + 60; const am = a0 + 30;
  const shape = annularSector(C, C, HUB_RADIUS + GAP, RIM_INNER - GAP, a0, a1);
  // étiquette en arc, toujours à l'endroit ; sur 2 lignes si elle est longue
  const bottom = am > 90 && am < 270;
  const label = CAT_LABELS[cat];
  const words = label.split(' & ');
  const lines = label.length > 20 && words.length === 2 ? [`${words[0]} &`, words[1]] : [label];
  const arcAt = (r: number) => {
    const rr = bottom ? r + 9 : r;
    const pa = polar(C, C, rr, bottom ? a1 - 3 : a0 + 3);
    const pb = polar(C, C, rr, bottom ? a0 + 3 : a1 - 3);
    return `M ${f(pa.x)} ${f(pa.y)} A ${rr} ${rr} 0 0 ${bottom ? 0 : 1} ${f(pb.x)} ${f(pb.y)}`;
  };
  const longest = Math.max(...lines.map((l) => l.length));
  const fs = Math.min(12.5, 150 / (longest * 0.7));
  // ligne 1 à l'extérieur en haut du plateau, à l'intérieur en bas (lecture naturelle)
  const radii = lines.length === 1 ? [RIM_INNER - 19] : bottom ? [RIM_INNER - 30, RIM_INNER - 17] : [RIM_INNER - 17, RIM_INNER - 30];
  const labelSvg = lines.map((ln, li) => `<path id="lbl${s}_${li}" d="${arcAt(radii[li])}" fill="none"/>
<text font-family="${FONT}" font-weight="900" font-size="${fs.toFixed(1)}" fill="#FFFFFF" stroke="${INK}" stroke-width="2.6" paint-order="stroke" stroke-linejoin="round" letter-spacing="0.4"><textPath href="#lbl${s}_${li}" xlink:href="#lbl${s}_${li}" startOffset="50%" text-anchor="middle">${ln.replace(/&/g, '&amp;')}</textPath></text>`).join('\n');
  const m = polar(C, C, lines.length > 1 ? 150 : 156, am);
  const slot = polar(C, C, HUB_RADIUS + 30, am);
  return `<path d="${shape}" fill="${col}"/>
<path d="${shape}" fill="url(#pattern)" opacity="0.22"/>
<path d="${shape}" fill="url(#sectorShade)"/>
${labelSvg}
<circle cx="${f(slot.x)}" cy="${f(slot.y)}" r="15" fill="#FFFFFF" fill-opacity="0.22" stroke="#FFFFFF" stroke-width="1.4" stroke-dasharray="3 2.5"/>
${wedgeIcon(slot.x, slot.y + 1, 10, col, am, '#FFFFFF')}
${mascotSvg(cat, m.x, m.y, 88)}`;
}

/** Plateau complet (sans les pions) en SVG autonome, 640 x 640. */
export function boardSvgString(opts: { standalone?: boolean } = {}): string {
  const defs = `<defs>
<radialGradient id="sectorShade" cx="50%" cy="50%" r="60%"><stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.18"/><stop offset="100%" stop-color="#000000" stop-opacity="0.10"/></radialGradient>
<linearGradient id="cellGloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.35"/><stop offset="55%" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>
<radialGradient id="lanternGlow"><stop offset="0%" stop-color="#FFF3A8" stop-opacity="0.95"/><stop offset="100%" stop-color="#FFE066" stop-opacity="0"/></radialGradient>
<radialGradient id="hubGlow" cx="50%" cy="40%" r="60%"><stop offset="0%" stop-color="#FFFFFF"/><stop offset="100%" stop-color="#E4F5FD"/></radialGradient>
<pattern id="pattern" width="28" height="28" patternUnits="userSpaceOnUse"><g fill="none" stroke="#FFFFFF" stroke-width="1.2"><rect x="7" y="7" width="14" height="14"/><rect x="7" y="7" width="14" height="14" transform="rotate(45 14 14)"/></g></pattern>
</defs>`;
  const parts: string[] = [];
  // plateau carré, coins arrondis, comme la boîte du jeu
  parts.push(`<rect x="2" y="2" width="${BOARD_SIZE - 4}" height="${BOARD_SIZE - 4}" rx="20" fill="#FFFFFF" stroke="#C9DCEA" stroke-width="3"/>`);
  parts.push(`<rect x="10" y="10" width="${BOARD_SIZE - 20}" height="${BOARD_SIZE - 20}" rx="14" fill="none" stroke="#E6F1F8" stroke-width="2"/>`);
  // coins : logo (haut-droite, bas-gauche) et légende des cases spéciales (haut-gauche, bas-droite)
  const logo = (x: number, y: number, r: number) => `<g transform="translate(${x} ${y}) rotate(${r})">
<text text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-style="italic" font-size="25" fill="#1E2340">Al-’Ilm</text>
<text y="14" text-anchor="middle" font-family="${FONT}" font-size="7.5" letter-spacing="1.6" fill="#E8178A">QUIZ EN FAMILLE</text></g>`;
  parts.push(logo(572, 70, 45));
  parts.push(logo(68, 578, 45));
  const legend = (x: number, y: number, r: number) => `<g transform="translate(${x} ${y}) rotate(${r})">
<rect x="-46" y="-30" width="92" height="60" rx="8" fill="#FFFFFF" stroke="#C9DCEA" stroke-width="1.4"/>
<path d="M -36 -21 L -40 -12 L -36.5 -12 L -38.5 -5 L -31 -15 L -35 -15 L -33 -21 Z" fill="#FFC21A" stroke="${INK}" stroke-width="0.7"/>
<text x="-26" y="-12" font-family="${FONT}" font-weight="800" font-size="8" fill="#1E2340">DUEL</text>
${dieIcon(-35, 3, 9, 0)}<text x="-26" y="6" font-family="${FONT}" font-weight="800" font-size="8" fill="#1E2340">REJOUE</text>
${star(-35, 20, 5, 2.3, '#FFC21A')}<text x="-26" y="23" font-family="${FONT}" font-weight="800" font-size="8" fill="#1E2340">AVANTAGE</text></g>`;
  parts.push(legend(66, 66, -45));
  parts.push(legend(574, 574, -45));
  // fond bleu clair de l'anneau et du centre (devient le filet entre les cases)
  parts.push(`<circle cx="${C}" cy="${C}" r="${RIM_OUTER + GAP}" fill="${FRAME}"/>`);
  parts.push(`<circle cx="${C}" cy="${C}" r="${RIM_OUTER + GAP}" fill="none" stroke="${FRAME_DARK}" stroke-width="1.5"/>`);
  for (let s = 0; s < 6; s++) parts.push(sectorArt(s));
  // rayons (bande bleu clair sous les cases)
  for (let i = 0; i < 6; i++) {
    const a = i * 60;
    const p0 = polar(C, C, HUB_RADIUS, a); const p1 = polar(C, C, RIM_INNER, a);
    parts.push(`<path d="M ${f(p0.x)} ${f(p0.y)} L ${f(p1.x)} ${f(p1.y)}" stroke="${FRAME}" stroke-width="${SPOKE_WIDTH + GAP}" stroke-linecap="butt"/>`);
  }
  for (const n of NODES) parts.push(cellArt(n));
  // moyeu : camembert à 6 parts, chacune tournée vers son secteur
  parts.push(`<circle cx="${C}" cy="${C}" r="${HUB_RADIUS + GAP}" fill="${FRAME}"/>`);
  parts.push(`<circle cx="${C}" cy="${C}" r="${HUB_RADIUS - 1}" fill="url(#hubGlow)" stroke="${FRAME_DARK}" stroke-width="1.2"/>`);
  for (let s = 0; s < 6; s++) {
    const col = CATEGORY_COLORS[SECTOR_CATS[s]];
    const d = annularSector(C, C, 16, HUB_RADIUS - 7, s * 60 + 3.5, s * 60 + 56.5);
    parts.push(`<path d="${d}" transform="translate(1.5 2.5)" fill="${shade(col, -0.35)}"/><path d="${d}" fill="${col}" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round"/><path d="${d}" fill="url(#cellGloss)"/>`);
  }
  parts.push(`<circle cx="${C}" cy="${C}" r="15" fill="#FFFFFF" stroke="${FRAME_DARK}" stroke-width="1.5"/>${star(C, C, 9, 4, '#FFC21A')}`);
  const body = `${defs}${parts.join('\n')}`;
  if (!opts.standalone) return body;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${BOARD_SIZE}" height="${BOARD_SIZE}" viewBox="0 0 ${BOARD_SIZE} ${BOARD_SIZE}">${body}</svg>`;
}

void SPOKE_WIDTH; void RIM_OUTER;

/** Mascotte seule, en SVG autonome (pour l'interface : duel, fenêtres). */
export function mascotStandalone(cat: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="100%" height="100%"><defs><radialGradient id="lanternGlow"><stop offset="0%" stop-color="#FFF3A8" stop-opacity="0.95"/><stop offset="100%" stop-color="#FFE066" stop-opacity="0"/></radialGradient></defs>${mascotInner(cat)}</svg>`;
}
