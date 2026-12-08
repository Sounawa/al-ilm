// Types partagés du jeu Al-'Ilm
export type Level = 'debutant' | 'intermediaire' | 'confirme' | 'expert';
export type Badge = 'sahih' | 'etabli' | 'hasan' | 'discute';

export interface Term {
  ar: string;
  translit: string;
  fr: string;
}

export interface Question {
  id: string;
  category?: string; // requis pour les questions personnalisées du mode Professeur
  level: Level;
  question: string;
  options: string[];
  answer: number;
  explanation: string;
  source: string;
  badge: Badge;
  terms?: Term[];
  deep?: string; // « Pour aller plus loin » (~60 mots) sur les questions Discuté
}

export interface CategoryMeta {
  category: string;
  name: string;
  icon: string;
  color: string;
  count: number;
}

export interface Bank {
  game: string;
  version: string;
  note: string;
  categories: CategoryMeta[];
  questions: Question[];
}

// Le plateau est décrit dans board.ts (BoardNode) : hub + rayons + anneau.

export type JokerKind = 'fifty' | 'hint' | 'second';

export interface JokerCard {
  kind: JokerKind;
  label: string;
  desc: string;
}

export interface Player {
  id: number;
  name: string;
  color: string;
  symbol?: string; // symbole du pion (étoile, croissant, cœur…)
  level: Level;    // difficulté propre à chaque joueur (Enfant… Étudiant)
  position: number; // -1 = hub (centre), 0..41 = case du plateau façon Trivial Pursuit
  parts: Record<string, boolean>; // fromages gagnés (1 par catégorie, jamais 2 identiques)
  jokers: JokerCard[];
  points: number;
  duelsWon: number;
  skipNext?: boolean; // carte événement : passe son prochain tour
  hubAnchor?: boolean; // carte « Ancrage au centre » : 1 question finale ratée sans ressortir (automatique)
  mustLeaveHub?: boolean; // a raté la question finale : doit ressortir du centre avant de retenter
  cards?: string[];   // cartes AVANTAGE gardées pour plus tard (ids), utilisables à son tour
}

export interface LogEntry {
  id: number;
  text: string;
  color?: string;
  player?: number; // identifiant du joueur pour le filtre du journal
  cat?: string;    // catégorie pour le filtre du journal
}

/** Couleurs vives façon Trivial Pursuit — LA source unique pour la 2D ET la 3D. */
export const CATEGORY_COLORS: Record<string, string> = {
  coran: '#1E5FE6',      // bleu roi (bien distinct du vert)
  sira: '#FFD200',       // jaune
  piliers: '#5DBB46',    // vert
  histoire: '#E0007A',   // rose fuchsia profond (bien distinct de l'orange)
  compagnons: '#8B2FB8', // violet
  croyance: '#FF9500',   // orange vif
};

/** Variantes pour le TEXTE sur fond clair (journal, étiquettes) — lisibles. */
export const CATEGORY_TEXT: Record<string, string> = {
  coran: '#1747B0',
  sira: '#9A7300',
  piliers: '#3A8A27',
  histoire: '#C2126F',
  compagnons: '#7A23A6',
  croyance: '#C46A00',
};

/** Couleur de texte lisible posée sur une couleur d'identité (en-têtes, pastilles). */
export function headerTextOn(bg: string): string {
  const light = ['#c9a961', '#d4b483', '#d8ba74', '#e0b457', '#ffd200', '#f7931e', '#5dbb46', '#12a9e8'];
  return light.includes(bg.toLowerCase()) ? '#1E2340' : '#FFFFFF';
}

// couleurs vives des pions, distinctes des 6 couleurs de thème (DA du plateau)
/** Nombre max de joueurs (le plateau n'a que 6 parts, mais on peut être plus nombreux). */
export const MAX_PLAYERS = 8;
export const PLAYER_COLORS = ['#FF5A5F', '#00B8A9', '#4C6FFF', '#B5651D', '#607D8B', '#C0CA33', '#9C27B0', '#FF9800'];
/** Anciennes couleurs (parties sauvegardées avant la DA plateau) → nouvelles. */
export const OLD_PLAYER_COLORS = ['#E0B457', '#7FA6C9', '#9BC49B', '#D68C9B', '#B79BD6', '#C9A961'];

export const BADGE_META: Record<Badge, { label: string; icon: string; desc: string; example: string; color: string }> = {
  sahih: { label: 'Sahih', icon: 'check', desc: 'Fiabilité parfaite : hadith authentique (Bukhari, Muslim)', example: 'Ex. : les 99 noms d\'Allah — Bukhari 2736', color: '#2E8B57' },
  etabli: { label: 'Établi', icon: 'book', desc: 'Fait coranique, historique ou terminologique établi', example: 'Ex. : les 114 sourates du mushaf', color: '#1F78B4' },
  hasan: { label: 'Hasan', icon: 'alert', desc: 'Hadith ou tradition de source bonne', example: 'Ex. : Bilal, premier muezzin — sira', color: '#B5651D' },
  discute: { label: 'Discuté', icon: 'search', desc: 'Fait débattu, présenté comme tel', example: 'Ex. : « cœur du Coran » pour Ya-Sin — tradition belle, chaîne faible', color: '#6B5B95' },
};

export const LEVEL_META: Record<Level, { label: string; desc: string; timer: number }> = {
  debutant: { label: 'Débutant', desc: 'Premiers pas — bases et repères essentiels, 4 options', timer: 75 },
  intermediaire: { label: 'Intermédiaire', desc: 'Pratique courante et repères solides — 4 options', timer: 60 },
  confirme: { label: 'Confirmé', desc: 'Fiqh malikite et sciences religieuses — précision requise', timer: 60 },
  expert: { label: 'Expert', desc: 'Cas fins, terminologie, sources — le plus corsé', timer: 75 },
};

export interface GameOptions {
  chrono: 'level' | 0 | 30 | 45 | 60 | 75; // 0 = temps illimité
  winParts: 2 | 3 | 4 | 5 | 6;             // format : 2 (mini) à 6 (standard)
  mode: 'classique' | 'equipe' | 'cooperatif';
  marathon: boolean;                        // retour au centre en 2 questions
  perf3d: boolean;                          // vue 3D allégée
  balance: boolean;                         // équilibrage doux : joker Indice au joueur distancé
  arSimplified: boolean;                    // arabe simplifié : phonétique mise en avant
  seniorSize: 22 | 26;                      // taille du texte en mode senior
  reducedMotion: boolean;                   // animations réduites (pulsations supprimées)
}

export type GameMode = GameOptions['mode'];
export const TEAM_NAMES = ['Équipe A', 'Équipe B'];
export const CUSTOM_KEY = 'alilm-custom-v1'; // éditeur du mode Professeur
