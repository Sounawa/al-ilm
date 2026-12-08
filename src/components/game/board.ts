// Géométrie du plateau — copie conforme de la structure du Trivial Pursuit (édition famille)
// Structure : un moyeu central (hub), 6 rayons de 3 cases, un anneau de 24 cases
// (6 cases fromage dans l'axe des rayons + 3 cases entre deux têtes).
// Total : 42 cases + le hub. Cases spéciales de l'anneau, aux mêmes places que le vrai :
// 3 DUEL (« Showdown ») et 3 REJOUE (« Roll again »), en alternance, sur la dernière case
// avant chaque tête (sens horaire) ; + 6 cases AVANTAGE (première case après chaque tête).
import bankData from '@/data/questions.json';
import type { Bank, Level, Question } from './types';

export const bank = bankData as unknown as Bank;

export const SECTIONS = 6;
export const SPOKE_CELLS = 3;   // cases par rayon entre le hub et l'anneau (comme le vrai plateau)
export const RIM_CELLS = 3;     // cases d'anneau entre deux têtes de rayon

export const HUB = -1;          // position du centre (départ / arrivée)

// ─── Modèle du plateau ───────────────────────────────────────────────────────
export type NodeKind = 'head' | 'cell' | 'avantage' | 'duel' | 'rollagain';

export interface BoardNode {
  id: number;         // 0..41 ; -1 = hub
  kind: NodeKind;
  cat: string;        // catégorie de la case (question posée)
  spoke?: number;     // rayon 0..5 (cases de rayon et têtes)
  step?: number;      // 1..3 depuis le hub (cases de rayon)
  seg?: number;       // segment d'anneau 0..5
  off?: number;       // position dans le segment 0..2
  angle: number;      // angle du centre, degrés (0 = haut, horaire)
  radius: number;     // rayon du centre de la case (coordonnées polaires, SVG 640)
}

export const CAT_KEYS = ['coran', 'sira', 'piliers', 'histoire', 'compagnons', 'croyance'] as const;

/**
 * Secteurs (grands triangles colorés entre deux rayons), dans le sens horaire depuis le haut.
 * Mêmes places que le vrai plateau : bleu en haut à gauche, violet en haut à droite, jaune à
 * droite, orange en bas à droite, vert en bas à gauche, rose à gauche.
 * SECTOR_CATS[s] = secteur centré sur l'angle s*60 + 30.
 */
export const SECTOR_CATS = ['compagnons', 'sira', 'croyance', 'piliers', 'histoire', 'coran'] as const;
export const sectorAngle = (cat: string) => SECTOR_CATS.indexOf(cat as typeof SECTOR_CATS[number]) * 60 + 30;

/** Couleur de la tête de rayon s (case fromage) : celle du secteur à sa gauche. */
const HEAD_CATS = ['coran', 'compagnons', 'sira', 'croyance', 'piliers', 'histoire'];
/** Couleurs de l'anneau (3 par segment) : jamais celle des deux têtes voisines, 3 cases par couleur. */
const RIM_CATS = [
  ['piliers', 'croyance', 'sira'],
  ['piliers', 'croyance', 'histoire'],
  ['coran', 'compagnons', 'histoire'],
  ['coran', 'histoire', 'sira'],
  ['croyance', 'coran', 'compagnons'],
  ['sira', 'compagnons', 'piliers'],
];
/** Couleurs des rayons : 3 couleurs différentes, jamais celle de la tête, 3 cases par couleur. */
const SPOKE_OFFSETS = [2, 4, 3];
const spokeCat = (i: number, j: number) =>
  CAT_KEYS[(CAT_KEYS.indexOf(HEAD_CATS[i] as typeof CAT_KEYS[number]) + SPOKE_OFFSETS[j - 1]) % SECTIONS];

const HEAD = (s: number) => s;                                   // 0..5
const RIM = (s: number, k: number) => 6 + s * RIM_CELLS + k;     // 6..23
const SPOKE = (i: number, j: number) => 24 + i * SPOKE_CELLS + (j - 1); // 24..41

// ─── Coordonnées (SVG 640 x 640, reprises par la 3D) ─────────────────────────
export const BOARD_SIZE = 640;
export const BOARD_CENTER = 320;
export const PLATE_RADIUS = 314;   // disque extérieur (liseré)
export const RIM_OUTER = 304;
export const RIM_INNER = 236;
export const HUB_RADIUS = 64;
export const SPOKE_WIDTH = 60;
export const GAP = 5;              // filet bleu clair entre les cases
const RIM_R = (RIM_INNER + RIM_OUTER) / 2;
const SPOKE_R = (j: number) => HUB_RADIUS + (j - 0.5) * ((RIM_INNER - HUB_RADIUS) / SPOKE_CELLS);

export const NODES: BoardNode[] = (() => {
  const nodes: BoardNode[] = [];
  for (let s = 0; s < SECTIONS; s++) {
    nodes.push({ id: HEAD(s), kind: 'head', cat: HEAD_CATS[s], spoke: s, angle: s * 60, radius: RIM_R });
  }
  for (let s = 0; s < SECTIONS; s++) {
    for (let k = 0; k < RIM_CELLS; k++) {
      // k=0 : AVANTAGE · k=1 : case couleur · k=2 : DUEL (segments pairs) ou REJOUE (impairs)
      const kind: NodeKind = k === 0 ? 'avantage' : k === 1 ? 'cell' : s % 2 === 0 ? 'duel' : 'rollagain';
      nodes.push({ id: RIM(s, k), kind, cat: RIM_CATS[s][k], seg: s, off: k, angle: s * 60 + 15 * (k + 1), radius: RIM_R });
    }
  }
  for (let i = 0; i < SECTIONS; i++) {
    for (let j = 1; j <= SPOKE_CELLS; j++) {
      nodes.push({ id: SPOKE(i, j), kind: 'cell', cat: spokeCat(i, j), spoke: i, step: j, angle: i * 60, radius: SPOKE_R(j) });
    }
  }
  return nodes;
})();

export const nodeById = (id: number): BoardNode | null =>
  id === HUB ? null : NODES[id] ?? null;

/** Cases AVANTAGE (répondre ou passer : carte avantage si juste, désavantage si faux). */
export const AVANTAGE_NODES = NODES.filter((n) => n.kind === 'avantage').map((n) => n.id);
/** Cases DUEL — 3 sur tout le plateau, aux places des « Showdown » du vrai jeu. */
export const DUEL_NODES = NODES.filter((n) => n.kind === 'duel').map((n) => n.id);

// ─── Anneau (têtes incluses) dans le sens horaire ───────────────────────────
export const RING_SEQ: number[] = (() => {
  const seq: number[] = [];
  for (let s = 0; s < SECTIONS; s++) {
    seq.push(HEAD(s));
    for (let k = 0; k < RIM_CELLS; k++) seq.push(RIM(s, k));
  }
  return seq;
})();

const ringPos = (id: number) => RING_SEQ.indexOf(id);
const ringCw = (id: number) => RING_SEQ[(ringPos(id) + 1) % RING_SEQ.length];
const ringCcw = (id: number) => RING_SEQ[(ringPos(id) - 1 + RING_SEQ.length) % RING_SEQ.length];

/** Cases voisines d'une case (graphe du plateau). */
export function neighbors(id: number): number[] {
  if (id === HUB) return Array.from({ length: SECTIONS }, (_, i) => SPOKE(i, 1));
  const n = nodeById(id)!;
  if (n.kind === 'head') return [ringCw(id), ringCcw(id), SPOKE(n.spoke!, SPOKE_CELLS)];
  if (n.seg !== undefined) return [ringCw(id), ringCcw(id)];
  const i = n.spoke!; const j = n.step!;
  return [j > 1 ? SPOKE(i, j - 1) : HUB, j < SPOKE_CELLS ? SPOKE(i, j + 1) : HEAD(i)];
}

/**
 * Toutes les cases atteignables en EXACTEMENT `steps` pas (règle Trivial Pursuit) :
 * pas de demi-tour, on ne traverse JAMAIS le centre ; on ne s'y ARRÊTE que si les fromages
 * requis sont réunis (compte exact). Renvoie, pour chaque case d'arrivée, le chemin
 * case par case (sans la case de départ) — le joueur touche directement la case voulue.
 */
export function reachableTargets(from: number, steps: number, hubAllowed: boolean): Map<number, number[]> {
  const out = new Map<number, number[]>();
  const walk = (cur: number, prev: number | null, path: number[]) => {
    if (path.length === steps) {
      if (cur === HUB && !hubAllowed) return;
      if (!out.has(cur)) out.set(cur, path);
      return;
    }
    // règle Trivial Pursuit : on ne TRAVERSE jamais le centre (on peut seulement en partir, ou s'y arrêter au compte exact)
    if (cur === HUB && path.length > 0) return;
    for (const nx of neighbors(cur)) {
      if (nx === prev) continue;
      walk(nx, cur, [...path, nx]);
    }
  };
  walk(from, null, []);
  return out;
}

/** Un pas en arrière simple (cartes Sabr, retard collectif) : reste sur place si impossible. */
export function backwardStep(from: number, hubAllowed: boolean): number {
  if (from === HUB) return HUB;
  const node = nodeById(from)!;
  if (node.kind === 'head') return SPOKE(node.spoke!, SPOKE_CELLS);
  if (node.seg !== undefined) return ringCcw(from);
  const i = node.spoke!; const j = node.step!;
  return j > 1 ? SPOKE(i, j - 1) : (hubAllowed ? HUB : from);
}

export function polar(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

/** Secteur annulaire entre a0 et a1 (degrés). */
export function annularSector(
  cx: number, cy: number, rIn: number, rOut: number, a0: number, a1: number,
): string {
  const p1 = polar(cx, cy, rOut, a0);
  const p2 = polar(cx, cy, rOut, a1);
  const p3 = polar(cx, cy, rIn, a1);
  const p4 = polar(cx, cy, rIn, a0);
  const largeArc = a1 - a0 > 180 ? 1 : 0;
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOut} ${rOut} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rIn} ${rIn} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

/** Contour exact d'une case (pour dessin, surbrillance et clic) en coordonnées SVG 640. */
export function cellPath(node: BoardNode, inset = GAP / 2): string {
  const c = BOARD_CENTER;
  if (node.seg !== undefined || node.kind === 'head') {
    const half = 7.5;
    // marge angulaire équivalente à `inset` px sur le rayon moyen
    const da = (inset / RIM_R) * (180 / Math.PI);
    return annularSector(c, c, RIM_INNER + inset, RIM_OUTER - inset, node.angle - half + da, node.angle + half - da);
  }
  // case de rayon : rectangle dans l'axe du rayon
  const len = (RIM_INNER - HUB_RADIUS) / SPOKE_CELLS;
  const r0 = node.radius - len / 2 + inset;
  const r1 = node.radius + len / 2 - inset;
  const w = SPOKE_WIDTH / 2 - inset;
  const rad = ((node.angle - 90) * Math.PI) / 180;
  const ux = Math.cos(rad); const uy = Math.sin(rad);
  const px = -uy; const py = ux;
  const pts = [[r0, -w], [r1, -w], [r1, w], [r0, w]].map(([r, o]) =>
    `${(c + ux * r + px * o).toFixed(2)} ${(c + uy * r + py * o).toFixed(2)}`);
  return `M ${pts.join(' L ')} Z`;
}

/** Position d'affichage d'un joueur sur une case (avec étalement si partage). */
export function pawnPos(id: number, rank: number, n: number): { x: number; y: number } {
  const cx = BOARD_CENTER;
  if (id === HUB) {
    const a = (rank * 360) / Math.max(n, 1) + 30;
    const p = polar(cx, cx, n > 6 ? 40 : n > 1 ? 30 : 0, a);
    return p;
  }
  const node = nodeById(id)!;
  const p = polar(cx, cx, node.radius, node.angle);
  const perp = ((node.angle + 90) * Math.PI) / 180;
  const spread = (rank - (n - 1) / 2) * (n > 5 ? 11 : 15);
  return { x: p.x + spread * Math.cos(perp), y: p.y + spread * Math.sin(perp) };
}

/** Case la plus proche d'un point du plateau (clic 3D / 2D). */
export function nodeAt(x: number, y: number): number | null {
  const c = BOARD_CENTER;
  const d = Math.hypot(x - c, y - c);
  if (d < HUB_RADIUS) return HUB;
  let best: number | null = null; let bd = Infinity;
  for (const n of NODES) {
    const p = polar(c, c, n.radius, n.angle);
    const dd = Math.hypot(p.x - x, p.y - y);
    if (dd < bd) { bd = dd; best = n.id; }
  }
  return bd < 40 ? best : null;
}

// ─── Cartes AVANTAGE / DÉSAVANTAGE (cases avantage) ─────────────────────────
// Sur une case Avantage, le joueur choisit : répondre ou passer. Bonne réponse = carte
// AVANTAGE (paquet vert), mauvaise réponse = carte DÉSAVANTAGE (paquet rouge, un malus).
export type CardEffect =
  | 'rejouer' | 'forward2' | 'back2' | 'back3' | 'free_wedge' | 'lose_wedge' | 'steal_next'
  | 'joker_hint' | 'joker_fifty' | 'joker_second' | 'freeze_next' | 'bonus_points' | 'goto_head'
  | 'skip_self' | 'swap_prev' | 'all_back' | 'duel' | 'lose_joker' | 'lose_points' | 'hub_anchor';

export interface EventCard {
  id: string;
  title: string;
  desc: string;
  effect: CardEffect;
  tone: 'good' | 'bad'; // good = carte avantage · bad = carte désavantage
}

export const EVENT_CARDS: EventCard[] = [
  // ── avantages ──
  { id: 'rejouer', title: 'Rejouez !', desc: 'Lancez à nouveau le dé tout de suite.', effect: 'rejouer', tone: 'good' },
  { id: 'baraka', title: 'Baraka', desc: 'Bénédiction du chemin : avancez de 2 cases supplémentaires.', effect: 'forward2', tone: 'good' },
  { id: 'ilm', title: 'Ilm offert', desc: 'Un savoir offert : choisissez un fromage de la couleur de votre choix.', effect: 'free_wedge', tone: 'good' },
  { id: 'charite', title: 'Émir du savoir', desc: 'Prenez le fromage de votre choix au joueur qui joue après vous (s\u2019il en a).', effect: 'steal_next', tone: 'good' },
  { id: 'indice', title: 'Indice offert', desc: 'Recevez un joker Indice : une piste, jamais la réponse.', effect: 'joker_hint', tone: 'good' },
  { id: 'filtrage', title: 'Filtrage offert', desc: 'Recevez un joker Filtrage : deux mauvaises réponses éliminées.', effect: 'joker_fifty', tone: 'good' },
  { id: 'seconde', title: 'Seconde chance', desc: 'Recevez le joker Seconde chance : une erreur pardonnée.', effect: 'joker_second', tone: 'good' },
  { id: 'treve', title: 'Trêve', desc: 'Le joueur qui joue après vous passe son prochain tour.', effect: 'freeze_next', tone: 'good' },
  { id: 'raccourci', title: 'Raccourci', desc: 'Allez directement sur la case fromage de votre choix et répondez à sa question.', effect: 'goto_head', tone: 'good' },
  { id: 'echange', title: 'Échange de places', desc: 'Échangez votre case avec celle du joueur précédent.', effect: 'swap_prev', tone: 'good' },
  { id: 'retard', title: 'Retard collectif', desc: 'Tous les autres joueurs reculent d\u2019une case.', effect: 'all_back', tone: 'good' },
  { id: 'ancrage', title: 'Ancrage au centre', desc: 'S\u2019active toute seule : si vous ratez la question finale, vous restez au centre et retentez au tour suivant, sans ressortir. Une seule fois.', effect: 'hub_anchor', tone: 'good' },
  { id: 'defi', title: 'Défi !', desc: 'Défiez l\'adversaire de votre choix : duel sur la couleur de cette case.', effect: 'duel', tone: 'good' },
  // ── désavantages (malus) ──
  { id: 'sabr', title: 'Sabr (patience)', desc: 'Reculez de 2 cases, sans question à l’arrivée. La patience aussi est un chemin.', effect: 'back2', tone: 'bad' },
  { id: 'detour', title: 'Long détour', desc: 'Reculez de 3 cases, sans question à l’arrivée.', effect: 'back3', tone: 'bad' },
  { id: 'oubli', title: 'Petit oubli', desc: 'Rendez un fromage de votre camembert (aucun si vous n\u2019en avez pas).', effect: 'lose_wedge', tone: 'bad' },
  { id: 'pause', title: 'Pause', desc: 'Vous passerez votre prochain tour — respirez, réfléchissez.', effect: 'skip_self', tone: 'bad' },
  { id: 'egare', title: 'Joker égaré', desc: 'Vous perdez un de vos jokers (aucun si vous n\u2019en avez pas).', effect: 'lose_joker', tone: 'bad' },
];

/** Paquet mélangé (Fisher-Yates) — pioché sans remise, mélangé à nouveau quand vide. */
export function shuffledDeck(): string[] {
  const ids = EVENT_CARDS.map((c) => c.id);
  for (let k = ids.length - 1; k > 0; k--) {
    const j = Math.floor(Math.random() * (k + 1));
    [ids[k], ids[j]] = [ids[j], ids[k]];
  }
  return ids;
}

export const cardById = (id: string): EventCard => EVENT_CARDS.find((c) => c.id === id) ?? EVENT_CARDS[0];

// ─── Enjeux du duel (règle de Yassin, 07/12/2026) ─────────────────────────
export interface DuelStakes {
  attackerGain: boolean;  // attaquant juste et ne l'avait pas : il gagne le fromage
  attackerLose: boolean;  // attaquant faux et l'avait : il le perd
  defenderGain: boolean;  // défenseur juste et ne l'avait pas : il gagne le fromage
  defenderLose: boolean;  // défenseur faux et l'avait : il le perd
}

/**
 * Duel sur le thème choisi, même règle pour les deux joueurs :
 * - bonne réponse : on gagne le fromage de cette couleur (ou on le garde) ;
 * - mauvaise réponse : on perd le fromage de cette couleur si on l'avait.
 */
export function duelStakes(attackerHas: boolean, defenderHas: boolean, attackerOk: boolean, defenderOk: boolean): DuelStakes {
  return {
    attackerGain: attackerOk && !attackerHas,
    attackerLose: !attackerOk && attackerHas,
    defenderGain: defenderOk && !defenderHas,
    defenderLose: !defenderOk && defenderHas,
  };
}

// ─── Questions ───────────────────────────────────────────────────────────────

const LEVEL_ORDER: Level[] = ['debutant', 'intermediaire', 'confirme', 'expert'];

export function categoryMeta(): Bank['categories'] {
  return bank.categories;
}

/**
 * Pioche une question : banque + questions personnalisées du mode Professeur (extra).
 * Dans une même partie, jamais deux fois la même question (tant qu'il en reste dans le thème),
 * et on évite une question dont la bonne réponse a déjà été donnée dans ce thème
 * (ex. deux questions qui ont « Salman al-Farisi » pour réponse) : sinon c'est trop facile.
 * Thème entièrement épuisé : on repart de la question posée il y a le plus longtemps.
 */
export function pickQuestion(
  category: string, level: Level, used: string[], extra: Question[] = [],
): Question | null {
  const prefix = catPrefix(category);
  if (!prefix) return null; // catégorie inconnue : aucun tirage
  const all = bank.questions.filter((q) => q.id.startsWith(prefix))
    .concat(extra.filter((q) => q.category === category));
  if (all.length === 0) return null;
  const usedSet = new Set(used);
  const answerOf = (q: Question) => (q.options[q.answer] ?? '').trim().toLowerCase();
  const givenAnswers = new Set(all.filter((q) => usedSet.has(q.id)).map(answerOf));
  const rand = (pool: Question[]) => pool[Math.floor(Math.random() * pool.length)];
  // 1) niveau du joueur d'abord, puis les autres niveaux ; d'abord sans réponse déjà donnée
  for (const avoidAnswers of [true, false]) {
    for (const lv of [level, ...LEVEL_ORDER.filter((l) => l !== level)]) {
      const pool = all.filter((q) => q.level === lv && !usedSet.has(q.id) && (!avoidAnswers || !givenAnswers.has(answerOf(q))));
      if (pool.length > 0) return rand(pool);
    }
  }
  // 2) tout le thème a été posé : la question la plus ancienne revient en premier
  for (const id of used) {
    const q = all.find((x) => x.id === id);
    if (q) return q;
  }
  return rand(all);
}

function catPrefix(category: string): string {
  const map: Record<string, string> = {
    coran: 'COR-', sira: 'SIR-', piliers: 'PIL-',
    histoire: 'HIS-', compagnons: 'COM-', croyance: 'CRO-',
  };
  return map[category] ?? '';
}

export const JOKERS: Record<string, { label: string; desc: string }> = {
  fifty: { label: 'Filtrage', desc: 'Élimine deux mauvaises réponses' },
  hint: { label: 'Indice', desc: 'Une piste contextuelle — jamais la réponse' },
  second: { label: 'Seconde chance', desc: 'Une mauvaise réponse pardonnée' },
};

// ─── Indice contextuel (jamais la réponse) ───────────────────────────────────
function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Mot normalisé (minuscules, sans accents ni ponctuation) pour la comparaison. */
function normWord(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
}

// mots-outils jamais bannis (trop fréquents dans les explications)
const STOP_WORDS = new Set([
  'des', 'les', 'aux', 'son', 'ses', 'est', 'par', 'sur', 'une', 'qui', 'que', 'quoi', 'dont',
  'pour', 'avec', 'dans', 'elle', 'elles', 'ils', 'nous', 'vous', 'leur', 'plus', 'moins', 'tres',
  'tout', 'tous', 'aussi', 'comme', 'donc', 'mais', 'chez', 'sans', 'sous', 'apres', 'avant',
  'entre', 'vers', 'etre', 'avoir', 'cette', 'leur', 'leur', 'cela', 'ainsi', 'alors', 'leur',
]);

/** Mots significatifs d'un texte (≥ 3 lettres, hors mots-outils). */
function significantWords(s: string): string[] {
  return s.split(/[\s;,.:()«»"’'!?—-]+/).map(normWord)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
}

/**
 * Indice pédagogique dérivé du contexte, SANS jamais dévoiler la bonne réponse (retour ami) :
 * la réponse, ses mots significatifs ET les termes arabes liés sont masqués mot à mot dans
 * l'explication (insensible aux accents et aux pluriels proches). Ex. : réponse « le pèlerinage
 * d'adieu » → « Hajjat al-Wada' » et « sermon d'adieu » deviennent « … al … » et « sermon d'… ».
 */
export function buildHint(q: Question): string {
  const answer = q.options[q.answer] ?? '';
  const bannedWords = new Set<string>(significantWords(answer));
  // termes arabes liés à la réponse : leur traduction ou leur translittération partage ses mots
  for (const t of q.terms ?? []) {
    const tw = significantWords(t.translit);
    const fw = significantWords(t.fr);
    const linked = tw.some((w) => bannedWords.has(w)) || fw.some((w) => bannedWords.has(w));
    if (linked) for (const w of [...tw, ...fw]) bannedWords.add(w);
  }
  // masquage mot à mot + variantes morphologiques (pluriels, verbes, dérivés) :
  // un token est masqué s'il partage son préfixe (5 lettres) avec un mot banni
  const bannedList = [...bannedWords];
  const tokenBanned = (n: string): boolean => {
    if (n.length < 3) return false;
    return bannedList.some((w) => {
      const L = Math.min(5, w.length, n.length);
      return n.slice(0, L) === w.slice(0, L);
    });
  };
  let base = (q.explanation ?? '')
    .split(/([\s;,.:()«»"’'!?—-]+)/)
    .map((tok) => {
      if (!tok || /^[\s;,.:()«»"’'!?—-]+$/.test(tok)) return tok;
      return tokenBanned(normWord(tok)) ? '…' : tok;
    })
    .join('');
  // par sécurité, la phrase exacte de la réponse est masquée aussi (chiffres, tournures)
  for (const b of [answer, ...q.options].filter(Boolean)) {
    base = base.replace(new RegExp(escapeRe(b), 'gi'), '…');
  }
  base = base.replace(/\s{2,}/g, ' ').replace(/(…(\s*…)*)/g, '…').trim();
  const usable = base.replace(/[….\s—-]/g, '').length >= 24;
  const generic = [
    'Relisez la question : le contexte (lieu, époque, personne) oriente vers la bonne piste.',
    'Écartez d\u2019abord les options qui contredisent l\u2019énoncé, puis tranchez entre les restantes.',
    'La question met en avant une caractéristique précise : cherchez l\u2019option qui la vérifie.',
    'Prenez chaque option une à une : demandez-vous « d\u2019où vient ce mot ? qui y correspond ? ».',
  ];
  const tip = generic[Math.floor(Math.random() * generic.length)];
  return usable ? `Piste : ${base} — ${tip}` : tip;
}
