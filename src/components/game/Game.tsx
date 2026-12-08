'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpenText, CheckCircle2, Dice5, Eye, EyeOff, Gem, GraduationCap, Info, Landmark, MoonStar,
  Play, Plus, Presentation, RotateCcw, ScrollText, Sparkles, Star, Swords,
  Timer, Trash2, Trophy, Volume2, VolumeX,
} from 'lucide-react';
import Board2D from './Board2D';
import { mascotStandalone } from './boardArt';
import DuelModal, { DuelPlayer } from './DuelModal';
import LevelInfoModal from './LevelInfoModal';
import PlayersPanel from './PlayersPanel';
import QuestionModal from './QuestionModal';
import { sfx, sfxCount, setMuted, useMuted } from './sounds';
import { exposeMetrics, finalizeMetrics, metrics, resetMetrics } from './metrics';
import {
  EventCard, HUB, JOKERS, NODES, bank, backwardStep, cardById, duelStakes,
  nodeById, pickQuestion, reachableTargets, shuffledDeck, SECTOR_CATS,
} from './board';
import { CardReveal, DiceThrow, PickBanner, StealFight, WedgeWin } from './Animations';
import { DuelScene, DuelSceneSpec, duelScene } from './DuelScenes';
import type { PickTarget } from './Board2D';
import type { DiceState } from './Board3D';
import BoardBoundary from './BoardBoundary';
import { standings, trackSince, type Standing } from './ranking';
import {
  CATEGORY_COLORS, CATEGORY_TEXT, CUSTOM_KEY, GameOptions, JokerCard, JokerKind,
  LEVEL_META, Level, LogEntry, MAX_PLAYERS, Player, PLAYER_COLORS, OLD_PLAYER_COLORS, Question, TEAM_NAMES,
} from './types';
import { TOKEN_SYMBOLS, symbolIcon } from './symbols';

const Board3D = dynamic(() => import('./Board3D'), {
  ssr: false,
  loading: () => (
    <div className="w-full max-w-[560px] mx-auto h-[420px] md:h-[480px] rounded-2xl border-2 border-[#1E2340]/20 grid place-items-center text-[#4A5275]">
      Chargement de la vue 3D…
    </div>
  ),
});

const CAT_KEYS = Object.keys(CATEGORY_COLORS);

const CAT_ICONS: Record<string, React.ReactNode> = {
  coran: <BookOpenText size={15} aria-hidden />,
  sira: <MoonStar size={15} aria-hidden />,
  piliers: <Landmark size={15} aria-hidden />,
  histoire: <ScrollText size={15} aria-hidden />,
  compagnons: <Star size={15} aria-hidden />,
  croyance: <Gem size={15} aria-hidden />,
};


type Phase = 'home' | 'setup' | 'playing' | 'winner' | 'editor' | 'prof';
const PASS_ID = -999; // « case » spéciale : rester sur place et passer son tour
type LandedKind = 'head' | 'cell' | 'final' | 'avantage';
type Modal =
  | null
  | { kind: 'question'; question: Question; category: string; reason: LandedKind }
  | { kind: 'duel'; attackerId: number; candidates: DuelPlayer[]; key: number }
  | { kind: 'card'; card: EventCard; playerName: string; fromHand?: boolean }
  | { kind: 'joker'; card: JokerCard }
  | { kind: 'info'; title: string; body: string; color?: string };

/** Option générique d'un choix bloquant (direction, catégorie de fromage…). */
interface ChoiceOption {
  id: string;
  label: string;
  sub?: string;
  color?: string; // clé de catégorie ou couleur directe
}

/** Overlay de choix : direction du déplacement, catégorie d'un fromage… */
interface ChoiceState {
  title: string;
  sub?: string;
  options: ChoiceOption[];
  resolve: (id: string) => void;
}

const DEFAULT_OPTS: GameOptions = {
  chrono: 'level', winParts: 6, mode: 'classique', marathon: false,
  perf3d: false, balance: false, arSimplified: false, seniorSize: 22, reducedMotion: false,
};
const SAVE_KEY = 'alilm-save-v5'; // v5 : plateau 42 cases façon Trivial Pursuit (positions incompatibles avec les anciennes)
// partie active dans CET onglet : si la page se recharge (mémoire iPhone, mise à jour), on reprend la partie au lieu de l'accueil
const ACTIVE_KEY = 'alilm-active';

interface WinnerMeta {
  kind: 'solo' | 'equipe' | 'coop-win';
  team?: 0 | 1;
}

const PART_KEYS = ['coran', 'sira', 'piliers', 'histoire', 'compagnons', 'croyance'];

const STEP_MS = 430;      // durée d'un pas de pion (case par case, visible)
const DICE_MS = 1250;     // durée de l'animation du dé
const MAX_EXTRA_ROLLS = 4; // garde-fou : rejouer (case + cartes) ne peut pas boucler à l'infini

export default function Game() {
  const [phase, setPhase] = useState<Phase>('home');
  // difficulté propre à chaque joueur (la même table peut mêler Débutant et Expert)
  const [levels, setLevels] = useState<Level[]>(Array(MAX_PLAYERS).fill('intermediaire'));
  const [senior, setSenior] = useState(false);
  const [opts, setOpts] = useState<GameOptions>(DEFAULT_OPTS);
  const [playerCount, setPlayerCount] = useState(2);
  const [names, setNames] = useState<string[]>(Array(MAX_PLAYERS).fill(''));
  const [colors, setColors] = useState<string[]>([...PLAYER_COLORS]);
  const [symbols, setSymbols] = useState<string[]>(Array(MAX_PLAYERS).fill('none'));

  // questions personnalisées du mode Professeur (éditeur + injection dans la pioche)
  const [customQs, setCustomQs] = useState<Question[]>([]);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_KEY);
      if (raw) setCustomQs(JSON.parse(raw));
    } catch { /* stockage indisponible */ }
  }, []);
  const saveCustom = (qs: Question[]) => {
    setCustomQs(qs);
    try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(qs)); } catch { /* stockage indisponible */ }
  };

  const [players, setPlayers] = useState<Player[]>([]);
  const [current, setCurrent] = useState(0);
  const [turnState, setTurnState] = useState<'idle' | 'rolling' | 'moving' | 'resolving'>('idle');
  const [dice, setDice] = useState<number | null>(null);
  const [used, setUsed] = useState<string[]>([]);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [modal, setModalState] = useState<Modal>(null);
  // ANTI DOUBLE-CLIC : la fenêtre ouverte est aussi gardée dans une ref, mise à jour tout de suite.
  // Chaque bouton qui ferme une fenêtre vérifie qu'elle est encore celle-là : un 2e clic (double-tap,
  // tablette, souris qui rebondit) ne peut plus rejouer la fin de question, sauter un joueur ou relancer 2 fois.
  const modalRef = useRef<Modal>(null);
  const setModal = useCallback((m: Modal) => { modalRef.current = m; setModalState(m); }, []);
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [winnerId, setWinnerId] = useState<number | null>(null);
  const [winnerMeta, setWinnerMeta] = useState<WinnerMeta>({ kind: 'solo' });

  // dé animé au centre de l'écran + choix de direction en cours de déplacement
  const [diceAnim, setDiceAnim] = useState<DiceState | null>(null);
  const [diceShow, setDiceShow] = useState(false); // dé 2D par-dessus le plateau
  // choix de la case d'arrivée : les cases possibles brillent sur le plateau, on touche la bonne
  const [pick, setPick] = useState<{ pid: number; steps: number; targets: PickTarget[]; canPass?: boolean; resolve: (id: number | null) => void } | null>(null);
  // fromages gagnés en attente d'animation (ils volent jusqu'au camembert avant d'apparaître)
  const [wedgeFx, setWedgeFx] = useState<{ pid: number; cat: string; key: number }[]>([]);
  // vol de fromage : bagarre animée, avec les camemberts des deux joueurs (avant / après le vol)
  const [fightFx, setFightFx] = useState<{
    thiefId: number; victimId: number; cat: string; key: number;
    thiefParts: Record<string, boolean>; victimParts: Record<string, boolean>; after: () => void;
  } | null>(null);
  // fin de duel : la scène animée de l'issue (16 cas), puis le tour passe
  const [duelFx, setDuelFx] = useState<{
    key: number; spec: DuelSceneSpec; cat: string; aId: number; dId: number; after: () => void;
    aParts: Record<string, boolean>; dParts: Record<string, boolean>;
  } | null>(null);
  // bonne réponse sans nouveau fromage : petit bandeau animé
  const [okFx, setOkFx] = useState<{ text: string; color: string; key: number } | null>(null);
  const showOk = (text: string, color: string) => {
    const key = Date.now();
    setOkFx({ text, color, key });
    sfx.ok();
    setTimeout(() => setOkFx((o) => (o && o.key === key ? null : o)), 1500);
  };
  const [choice, setChoice] = useState<ChoiceState | null>(null);
  // paquet de cartes événement : mélange une fois par partie, pioché sans remise
  const [deck, setDeck] = useState<string[]>(() => shuffledDeck());

  // mode coopératif : parts collectives
  const [collectiveParts, setCollectiveParts] = useState<Record<string, boolean>>(
    { coran: false, sira: false, piliers: false, histoire: false, compagnons: false, croyance: false });

  // tutoriel léger (2 encarts contextuels) + file d'attente de l'action encadrée
  const [tut, setTut] = useState({ dice: false, duel: false });
  const [tutQueue, setTutQueue] = useState<(() => void) | null>(null);
  // marathon : retour au centre validé en 2 questions d'affilée
  const [finalSteps, setFinalSteps] = useState(0);

  // journal filtrable (prénoms) + légendes repliables
  const [hasSave, setHasSave] = useState(false);
  // ⓘ niveau : fenêtre d'information sur ce que pose chaque difficulté (retour ami)
  const [levelInfo, setLevelInfo] = useState<Level | null>(null);

  // reprise automatique : la page s'est rechargée en pleine partie (mémoire, mise à jour…) → on reprend
  const autoResumed = useRef(false);
  // tant qu'on n'a pas vérifié la sauvegarde, on n'affiche pas l'accueil (sinon il « clignote » avant la reprise)
  const [booted, setBooted] = useState(false);
  useEffect(() => {
    if (autoResumed.current) return;
    autoResumed.current = true;
    try {
      if (sessionStorage.getItem(ACTIVE_KEY) === '1' && localStorage.getItem(SAVE_KEY)) resumeGame();
    } catch { /* stockage indisponible */ }
    setBooted(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // l'onglet est « en partie » tant qu'on joue ; seul Quitter / la victoire le libère
  useEffect(() => {
    try {
      if (phase === 'playing') sessionStorage.setItem(ACTIVE_KEY, '1');
      else if (phase === 'home' || phase === 'winner' || phase === 'setup') sessionStorage.removeItem(ACTIVE_KEY);
    } catch { /* stockage indisponible */ }
  }, [phase]);

  // reprise de partie : présence d'une sauvegarde quand on est à l'accueil
  useEffect(() => {
    if (phase === 'home') {
      try { setHasSave(!!localStorage.getItem(SAVE_KEY)); } catch { setHasSave(false); }
    }
  }, [phase]);

  const catName = useCallback((c: string) => bank.categories.find((x) => x.category === c)?.name ?? c, []);

  const addLog = useCallback((text: string, color?: string, player?: number, cat?: string) => {
    setLog((l) => [{ id: Date.now() + Math.random(), text, color, player, cat }, ...l].slice(0, 60));
  }, []);

  const partsCount = (p: Player) => Object.values(p.parts).filter(Boolean).length;

  /** La part du secteur est-elle déjà acquise (joueur / équipe / coopératif) ? */
  const sectorPartOwned = useCallback((cat: string, pid: number) => {
    if (opts.mode === 'cooperatif') return collectiveParts[cat];
    if (opts.mode === 'equipe') return players.some((p) => teamOf(p.id) === teamOf(pid) && p.parts[cat]);
    return players.find((p) => p.id === pid)?.parts[cat] ?? false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opts.mode, collectiveParts, players]);

  // ─── modes : équipe et coopératif ───────────────────────
  const teamOf = (pid: number) => (opts.mode === 'equipe' ? ((pid % 2) as 0 | 1) : -1);

  const teamUnion = useCallback((team: number) => {
    let count = 0;
    for (const c of CAT_KEYS) {
      if (players.some((p) => teamOf(p.id) === team && p.parts[c])) count++;
    }
    return count;
  }, [players, opts.mode]);

  const coopCount = useMemo(
    () => Object.values(collectiveParts).filter(Boolean).length,
    [collectiveParts],
  );

  // ─── démarrage / reprise ──────────────────────────────────────────────────
  const startGame = () => {
    const ps: Player[] = Array.from({ length: playerCount }, (_, i) => ({
      id: i,
      name: names[i]?.trim() || `Joueur ${i + 1}`,
      color: colors[i] ?? PLAYER_COLORS[i],
      symbol: symbols[i] ?? 'none',
      level: levels[i] ?? 'intermediaire',
      position: -1,
      parts: { coran: false, sira: false, piliers: false, histoire: false, compagnons: false, croyance: false },
      jokers: [],
      points: 0,
      duelsWon: 0,
    }));
    setPlayers(ps);
    setCurrent(0);
    setTurnState('idle');
    setDice(null);
    setUsed([]);
    setCollectiveParts({ coran: false, sira: false, piliers: false, histoire: false, compagnons: false, croyance: false });
    setFinalSteps(0);
    const modeLabel = opts.mode === 'cooperatif'
      ? 'mode COOPÉRATIF — les 6 parts se gagnent ensemble, puis retour au centre pour la victoire collective'
      : opts.mode === 'equipe'
        ? 'mode ÉQUIPES — sièges alternés entre Équipe A (impairs) et Équipe B (pairs)'
        : `format ${opts.winParts} parts${opts.marathon ? ', marathon : retour au centre en 2 questions' : ''}`;
    const lvlSummary = ps.map((p) => `${p.name} : ${LEVEL_META[p.level].label}`).join(' · ');
    setLog([{ id: 1, text: `La partie commence — difficulté propre à chaque joueur (${lvlSummary})${senior ? ', mode senior (sans chrono)' : ''}, ${modeLabel}.`, color: '#A86F00' }]);
    setModal(null);
    setWinnerId(null);
    setWinnerMeta({ kind: 'solo' });
    setTut({ dice: false, duel: false });
    setTutQueue(null);
    setPhase('playing');
    resetMetrics(ps.map((p) => LEVEL_META[p.level].label).join(' / '), senior, playerCount);
    exposeMetrics();
    try { localStorage.removeItem(SAVE_KEY); } catch { /* stockage indisponible */ }
  };

  const resumeGame = () => {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const s = JSON.parse(raw);
      setSenior(s.senior);
      setOpts({ ...DEFAULT_OPTS, ...s.opts });
      // migration des anciennes sauvegardes : le niveau global devient la difficulté de chaque joueur
      // + anciennes couleurs pâles → couleurs vives de la DA plateau
      setPlayers((s.players ?? []).map((p: Player) => {
        const oi = OLD_PLAYER_COLORS.indexOf(p.color);
        return { ...p, level: p.level ?? s.level ?? 'intermediaire', color: oi >= 0 ? PLAYER_COLORS[oi] : p.color };
      }));
      setCurrent(s.current);
      setDice(s.dice);
      setUsed(s.used);
      setLog(s.log);
      setTut(s.tut);
      setTutQueue(null);
      setModal(null);
      setWinnerId(null);
      setWinnerMeta({ kind: 'solo' });
      setCollectiveParts(s.collectiveParts ?? { coran: false, sira: false, piliers: false, histoire: false, compagnons: false, croyance: false });
      setFinalSteps(s.finalSteps ?? 0);
      setDeck(Array.isArray(s.deck) && s.deck.length > 0 ? s.deck : shuffledDeck());
      setTurnState('idle');
      setPhase('playing');
      const lvlSummary = (s.players ?? []).map((p: Player) => LEVEL_META[p.level ?? 'intermediaire']?.label ?? '-').join(' / ');
      resetMetrics(lvlSummary || s.level || '-', s.senior, s.players?.length ?? 0);
      exposeMetrics();
    } catch { /* sauvegarde illisible : ignorée */ }
  };

  // fanfare de victoire
  useEffect(() => { if (phase === 'winner') sfx.victory(); }, [phase]);

  // partie de test (?test=duel|six|centre|ancre) : jamais sauvegardée, pour ne pas écraser une vraie partie
  const testRef = useRef(false);

  // sauvegarde automatique de la partie en cours
  useEffect(() => {
    if (testRef.current) return;
    if (phase === 'playing') {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify({ senior, opts, players, current, dice, used, log, tut, collectiveParts, finalSteps, deck }));
      } catch { /* stockage indisponible */ }
    } else if (phase === 'winner') {
      // partie terminée : la sauvegarde est consommée. À l'accueil on la CONSERVE
      // pour permettre « Reprendre la partie en cours » après une sortie.
      try { localStorage.removeItem(SAVE_KEY); } catch { /* stockage indisponible */ }
    }
  }, [phase, senior, opts, players, current, dice, used, log, tut, collectiveParts, finalSteps, deck]);

  // ─── helpers d'état ────────────────────────────────────────────────────────
  const cur = players[current];

  const hasAllParts = useMemo(() => {
    if (!cur) return false;
    if (opts.mode === 'cooperatif') return coopCount >= 6;
    if (opts.mode === 'equipe') return teamUnion(teamOf(cur.id)) >= opts.winParts;
    return partsCount(cur) >= opts.winParts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, opts.mode, opts.winParts, coopCount, teamUnion]);

  // chrono effectif : senior = illimité ; sinon réglage de la partie, ou chrono du niveau du joueur dont c'est le tour
  const effectiveSeconds = senior ? 0 : (opts.chrono === 'level' ? LEVEL_META[cur?.level ?? 'intermediaire'].timer : opts.chrono);

  // ─── déplacements ──────────────────────────────────────────────────────────
  // anti double-clic des boutons de tour (dé, question finale) : un 2e clic dans la même seconde est ignoré
  const lastTurnClickRef = useRef(0);
  const turnClickTooSoon = () => {
    const now = Date.now();
    if (now - lastTurnClickRef.current < 1000) return true;
    lastTurnClickRef.current = now;
    return false;
  };
  const playersRef = useRef(players);
  playersRef.current = players;
  const advanceTurn = useCallback(() => {
    setFinalSteps(0);
    setTurnState('idle');
    // nombre de joueurs lu à l'instant T (pas celui figé dans une vieille fermeture :
    // les chaînes async dé → déplacement gardent des callbacks du premier rendu)
    setCurrent((c) => (c + 1) % Math.max(playersRef.current.length, 1));
  }, []);

  // équilibrage doux : le joueur distancé de 2 parts ou plus reçoit un Indice gratuit
  useEffect(() => {
    if (phase !== 'playing' || !opts.balance || players.length < 2 || opts.mode === 'cooperatif') return;
    const curP = players[current];
    if (!curP) return;
    const leader = Math.max(...players.map(partsCount));
    if (leader - partsCount(curP) >= 2 && curP.jokers.length < 3 && !curP.jokers.some((j) => j.kind === 'hint')) {
      giveJoker(curP.id, { kind: 'hint', label: JOKERS.hint.label, desc: JOKERS.hint.desc });
      addLog(`Équilibrage doux : ${curP.name} reçoit un Indice gratuit.`, '#A86F00', curP.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, phase, opts.balance, players]);

  const movePlayer = useCallback((pid: number, newPos: number) => {
    setPlayers((ps) => ps.map((p) => (p.id === pid ? { ...p, position: newPos, mustLeaveHub: newPos === HUB ? p.mustLeaveHub : false } : p)));
  }, []);

  const givePoint = useCallback((pid: number) => {
    setPlayers((ps) => ps.map((p) => (p.id === pid ? { ...p, points: p.points + 1 } : p)));
  }, []);

  const pushWedgeFx = useCallback((pid: number, cat: string) => {
    if (stateRef.current.reducedMotion) return;
    setWedgeFx((q) => [...q, { pid, cat, key: Date.now() + Math.random() }]);
  }, []);

  const givePart = useCallback((pid: number, cat: string, silent = false) => {
    setPlayers((ps) => ps.map((p) => (p.id === pid ? { ...p, parts: { ...p.parts, [cat]: true } } : p)));
    if (!silent) pushWedgeFx(pid, cat);
  }, [pushWedgeFx]);

  const giveCollectivePart = useCallback((cat: string) => {
    setCollectiveParts((cp) => ({ ...cp, [cat]: true }));
    pushWedgeFx(-2, cat);
  }, [pushWedgeFx]);

  const removePart = useCallback((pid: number, cat: string, silent = false) => {
    if (!silent) sfx.lose();
    setPlayers((ps) => ps.map((p) => (p.id === pid ? { ...p, parts: { ...p.parts, [cat]: false } } : p)));
  }, []);

  /** Vol d'un fromage : la bagarre se joue (camemberts avant → après), puis `after`. */
  const stealPart = useCallback((thief: Player, victim: Player, cat: string, after: () => void) => {
    removePart(victim.id, cat, true);
    givePart(thief.id, cat, true);
    if (stateRef.current.reducedMotion) { after(); return; }
    setFightFx({
      thiefId: thief.id, victimId: victim.id, cat, key: Date.now() + Math.random(),
      thiefParts: { ...thief.parts }, victimParts: { ...victim.parts }, after,
    });
  }, [removePart, givePart]);

  const giveJoker = useCallback((pid: number, card: JokerCard) => {
    setPlayers((ps) => ps.map((p) => (p.id === pid ? { ...p, jokers: [...p.jokers, card].slice(0, 3) } : p)));
  }, []);

  const consumeJoker = useCallback((pid: number, kind: JokerKind) => {
    setPlayers((ps) => ps.map((p) => {
      if (p.id !== pid) return p;
      const idx = p.jokers.findIndex((j) => j.kind === kind);
      const jokers = [...p.jokers];
      if (idx >= 0) jokers.splice(idx, 1);
      return { ...p, jokers };
    }));
  }, []);

  // ─── tutoriel léger : 3 encarts contextuels ────────────────────────────────
  const queueTutorial = useCallback((fn: () => void, title: string, body: string) => {
    setTutQueue(() => fn);
    setModal({ kind: 'info', title, body, color: '#A86F00' });
  }, []);

  const onInfoOk = () => {
    if (modal?.kind !== 'info' || modalRef.current !== modal) return;
    setModal(null);
    const fn = tutQueue;
    setTutQueue(null);
    if (fn) fn();
    else advanceTurn();
  };

  // ─── moteur de déplacement (façon Trivial Pursuit) ────────────────────────
  // Dé animé au centre, avancée case par case avec choix de direction aux
  // intersections, hub accessible uniquement au compte exact avec les fromages.
  const runIdRef = useRef(0);           // annule les flux asynchrones obsolètes
  const depthRef = useRef(0);           // profondeur de rejouer (garde-fou boucles)
  // replay : la carte vient d'une bonne réponse sur case AVANTAGE → après la carte, le joueur rejoue
  const cardCtxRef = useRef<{ runId: number; depth: number; nodeCat: string; replay?: boolean }>({ runId: 0, depth: 0, nodeCat: '' });
  const usedRef = useRef<string[]>(used);
  const deckRef = useRef<string[]>(deck);
  const stateRef = useRef({ players, opts, customQs, collectiveParts, reducedMotion: opts.reducedMotion });
  stateRef.current = { players, opts, customQs, collectiveParts, reducedMotion: opts.reducedMotion };
  usedRef.current = used;
  deckRef.current = deck;

  // toute sortie de l'écran de jeu (quitter, victoire, reprise) annule les chaînes
  // asynchrones de déplacement — sinon elles continueraient sur la partie suivante
  useEffect(() => {
    if (phase !== 'playing') {
      runIdRef.current++;
      setChoice(null);
      setPick(null);
      setDiceAnim(null);
      setDiceShow(false);
      setWedgeFx([]);
      setFightFx(null);
      setDuelFx(null);
    }
  }, [phase]);

  const markUsed = useCallback((id: string) => {
    // une question re-posée (thème épuisé) passe en fin de liste : elle redevient la plus récente
    usedRef.current = [...usedRef.current.filter((x) => x !== id), id];
    setUsed(usedRef.current);
  }, []);

  /** Pioche la prochaine carte AVANTAGE (good) ou DÉSAVANTAGE (bad) du paquet mélangé. */
  const takeFromDeck = useCallback((tone: 'good' | 'bad'): EventCard => {
    let d = [...deckRef.current];
    let i = d.findIndex((id) => cardById(id).tone === tone);
    if (i < 0) { d = shuffledDeck(); i = d.findIndex((id) => cardById(id).tone === tone); }
    const [id] = d.splice(i, 1);
    deckRef.current = d;
    setDeck(d);
    return cardById(id);
  }, []);

  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

  /** Fromages requis réunis ? (joueur, équipe ou collectivité selon le mode) */
  const hasAllPartsFor = useCallback((pid: number): boolean => {
    const st = stateRef.current;
    const need = st.opts.mode === 'cooperatif' ? 6 : st.opts.winParts;
    if (st.opts.mode === 'cooperatif') {
      return Object.values(st.collectiveParts).filter(Boolean).length >= need;
    }
    if (st.opts.mode === 'equipe') {
      const owned = new Set<string>();
      for (const x of st.players) {
        if (x.id % 2 === pid % 2) for (const c of CAT_KEYS) if (x.parts[c]) owned.add(c);
      }
      return owned.size >= need;
    }
    const p = st.players.find((x) => x.id === pid);
    return !!p && Object.values(p.parts).filter(Boolean).length >= need;
  }, []);

  const ownedCatsFor = useCallback((pid: number): string[] => {
    const st = stateRef.current;
    if (st.opts.mode === 'cooperatif') return CAT_KEYS.filter((c) => st.collectiveParts[c]);
    if (st.opts.mode === 'equipe') return CAT_KEYS.filter((c) => st.players.some((x) => x.id % 2 === pid % 2 && x.parts[c]));
    const p = st.players.find((x) => x.id === pid);
    return p ? CAT_KEYS.filter((c) => p.parts[c]) : [];
  }, []);

  /** Choix bloquant (direction, catégorie…) résolu par l'overlay. */
  const askChoice = useCallback((title: string, sub: string | undefined, options: ChoiceState['options'], runId: number): Promise<string | null> => {
    return new Promise((resolve) => {
      setChoice({
        title, sub, options,
        resolve: (id: string) => {
          setChoice(null);
          resolve(runIdRef.current === runId ? id : null);
        },
      });
    });
  }, []);

  const randCat = () => CAT_KEYS[Math.floor(Math.random() * CAT_KEYS.length)];

  // ─── résolution des cases ──────────────────────────────────────────────────
  const openQuestion = useCallback((category: string, landed: LandedKind, pid: number) => {
    // la difficulté suit le joueur qui répond (pas un niveau global)
    const pidLevel = stateRef.current.players.find((p) => p.id === pid)?.level ?? 'intermediaire';
    const q = pickQuestion(category, pidLevel, usedRef.current, stateRef.current.customQs);
    if (!q) {
      addLog('Aucune question disponible pour cette catégorie.', '#D81B60');
      advanceTurn();
      return;
    }
    markUsed(q.id);
    const name = stateRef.current.players.find((p) => p.id === pid)?.name ?? '';
    metrics.questions++;
    if (landed !== 'final') metrics.cellQuestions++;
    setModal({ kind: 'question', question: q, category, reason: landed });
    addLog(`${name} — question ${landed === 'final' ? 'finale' : landed === 'head' ? 'fromage' : ''} : ${catName(category)}`, CATEGORY_TEXT[category] ?? CATEGORY_COLORS[category], pid, category);
  }, [markUsed, addLog, advanceTurn, catName]);

  const doDuel = useCallback((category: string, pid: number) => {
    const st = stateRef.current;
    const ps = st.players;
    const attacker = ps.find((p) => p.id === pid);
    if (!attacker) { advanceTurn(); return; }
    // adversaires possibles : tout le monde sauf soi (en équipes : uniquement l'équipe adverse)
    const cands = ps.filter((p) => p.id !== pid && (st.opts.mode !== 'equipe' || p.id % 2 !== pid % 2));
    if (ps.length < 2 || cands.length === 0 || st.opts.mode === 'cooperatif') {
      // duel impossible (solo, coopératif = une seule équipe) : simple question de la couleur
      openQuestion(category, 'cell', pid);
      return;
    }
    // l'attaquant choisit son adversaire (en voyant ses fromages), puis le thème = le fromage en jeu
    setModal({
      kind: 'duel', attackerId: pid, key: Date.now(),
      // classement : le plus de fromages d'abord, puis le plus de bonnes réponses (celui qui risque le plus de gagner en tête)
      candidates: [...cands]
        .sort((x, y) => partsCount(y) - partsCount(x) || y.points - x.points)
        .map((p) => ({ id: p.id, name: p.name, color: p.color, symbol: p.symbol, parts: p.parts })),
    });
    addLog(`${attacker.name} lance un DUEL — il choisit son adversaire et le thème !`, '#B5533C', pid);
  }, [openQuestion, markUsed, advanceTurn, catName]);

  // outil de test, en développement seulement : window.__alilmTest.duel() ouvre un duel pour le joueur courant
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    (window as unknown as { __alilmTest?: object }).__alilmTest = {
      duel: (pid: number) => doDuel('', pid),
      win: (pid: number) => { setWinnerId(pid); setWinnerMeta({ kind: 'solo' }); setPhase('winner'); },
      sfx: () => ({ ...sfxCount }),
      pick: (cat: string, lvl: Level, used: string[]) => pickQuestion(cat, lvl, used),
      part: (pid: number, cat: string) => givePart(pid, cat),
    };
  }, [doDuel, givePart]);

  // test en développement : http://localhost:3000/?test=duel → Jess tombe sur une case DUEL contre Karim.
  // Jess a 1 fromage (Sîra), Karim en a 3 (Coran, Histoire, Croyance) : si Jess choisit un de ces thèmes,
  // répond juste et Karim faux, Jess lui vole le fromage (bagarre).
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    const mode = new URLSearchParams(location.search).get('test');
    if (mode !== 'duel' && mode !== 'six' && mode !== 'centre' && mode !== 'ancre' && mode !== 'rang' && mode !== 'huit' && mode !== 'classement') return;
    testRef.current = true;
    const none = { coran: false, sira: false, piliers: false, histoire: false, compagnons: false, croyance: false };
    const mk = (id: number, name: string, parts: Partial<typeof none>): Player => ({
      id, name, color: PLAYER_COLORS[id], symbol: 'none', level: 'intermediaire', position: -1,
      parts: { ...none, ...parts }, jokers: [], points: 0, duelsWon: 0,
    });
    const demoTimers: ReturnType<typeof setTimeout>[] = [];
    const t = setTimeout(() => {
      const all = { coran: true, sira: true, piliers: true, histoire: true, compagnons: true, croyance: true };
      if (mode === 'classement') {
        // ?test=classement : démo automatique du classement à 4 (rien n'est sauvegardé)
        setPlayers([
          { ...mk(0, 'Jess', { sira: true, coran: true }), position: 3 },
          { ...mk(1, 'Karim', { piliers: true }), position: 9 },
          { ...mk(2, 'Lina', { histoire: true }), position: 15 },
          { ...mk(3, 'Moha', {}), position: 21 },
        ]);
        setCurrent(0); setTurnState('resolving'); setDice(null); setUsed([]); setFinalSteps(0);
        setLog([{ id: 1, text: 'DÉMO du classement : regardez la couronne et les surnoms.', color: '#A86F00' }]);
        setTut({ dice: true, duel: true }); setTutQueue(null);
        setModal(null); setWinnerId(null); setPhase('playing');
        const steps: [number, string, number][] = [
          [3, 'coran', 3500], [3, 'sira', 1200],                      // Moha rejoint Jess en tête (égalité : la couronne reste à Jess)
          [1, 'coran', 5500], [1, 'sira', 1200], [1, 'croyance', 1200], // Karim passe devant : la couronne s'envole chez lui
          [2, 'coran', 5500], [2, 'sira', 1200], [2, 'piliers', 1200], [2, 'croyance', 1200], // Lina double tout le monde
        ];
        let at = 0;
        steps.forEach(([pid, cat, wait]) => { at += wait; demoTimers.push(setTimeout(() => givePart(pid, cat), at)); });
        return;
      }
      if (mode === 'huit') {
        // ?test=huit : 8 joueurs, pour vérifier que le panneau tient à l'écran
        const N = ['Jess', 'Karim', 'Lina', 'Moha', 'Sami', 'Nour', 'Ilyes', 'Sara'];
        setPlayers(N.map((nm, k) => ({ ...mk(k, nm, k < 3 ? { coran: true } : {}), position: [3, 9, 15, 21][k % 4] })));
        setCurrent(0); setTurnState('idle'); setDice(null); setUsed([]); setFinalSteps(0);
        setLog([{ id: 1, text: 'Partie de TEST : 8 joueurs.', color: '#A86F00' }]);
        setTut({ dice: true, duel: true }); setTutQueue(null);
        setModal(null); setWinnerId(null); setPhase('playing');
        return;
      }
      if (mode === 'rang') {
        // ?test=rang : Jess 1re (2 fromages), Karim 2e, Moha dernier — pour voir la couronne changer de pion
        setPlayers([{ ...mk(0, 'Jess', { sira: true, coran: true }), position: 3 }, { ...mk(1, 'Karim', { coran: true }), position: 9 }, mk(2, 'Moha', {})]);
        setCurrent(0); setTurnState('idle'); setDice(null); setUsed([]); setFinalSteps(0);
        setLog([{ id: 1, text: 'Partie de TEST : classement.', color: '#A86F00' }]);
        setTut({ dice: true, duel: true }); setTutQueue(null);
        setModal(null); setWinnerId(null); setPhase('playing');
        return;
      }
      if (mode !== 'duel') {
        // ?test=six : Jess a les 6 fromages sur le plateau · ?test=centre : elle est déjà au centre
        const jess = { ...mk(0, 'Jess', all), position: mode === 'six' ? 3 : HUB, hubAnchor: mode === 'ancre' };
        setPlayers([jess, mk(1, 'Karim', { coran: true }), mk(2, 'Moha', { sira: true })]);
        setCurrent(0); setTurnState('idle'); setDice(null); setUsed([]); setFinalSteps(0);
        setLog([{ id: 1, text: `Partie de TEST : Jess a les 6 fromages${mode !== 'six' ? ' et est au centre' : ''}${mode === 'ancre' ? ' avec la carte Ancrage' : ''}.`, color: '#A86F00' }]);
        setTut({ dice: true, duel: true }); setTutQueue(null);
        setModal(null); setWinnerId(null); setPhase('playing');
        return;
      }
      setPlayers([mk(0, 'Jess', { sira: true }), mk(1, 'Karim', { coran: true, histoire: true, croyance: true }),
        mk(2, 'Moha', { sira: true, piliers: true, compagnons: true, coran: true })]);
      setCurrent(0); setTurnState('idle'); setDice(null); setUsed([]); setFinalSteps(0);
      setLog([{ id: 1, text: 'Partie de TEST : Jess tombe sur une case DUEL.', color: '#A86F00' }]);
      setTut({ dice: true, duel: true }); setTutQueue(null);
      setModal(null); setWinnerId(null); setPhase('playing');
      setTimeout(() => doDuel('', 0), 700);
    }, 300);
    return () => { clearTimeout(t); demoTimers.forEach(clearTimeout); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Déclenche un duel (case duel ou carte Défi) avec l'encart tuto la première fois. */
  const startDuel = useCallback((category: string, pid: number) => {
    if (!tut.duel) {
      setTut((t) => ({ ...t, duel: true }));
      queueTutorial(
        () => doDuel(category, pid),
        'Le duel',
        'Duel : touchez la CARTE de l\'adversaire (vous voyez son camembert et ses fromages), puis choisissez le THÈME : c\'est le fromage en jeu. Même question pour les deux, réponses cachées jusqu\'à la fin. Pour chacun des deux : bonne réponse, il gagne ce fromage (ou le garde) ; mauvaise réponse, il le perd s\'il l\'avait.',
      );
      return;
    }
    doDuel(category, pid);
  }, [tut.duel, queueTutorial, doDuel]);

  // ─── animation du dé + avancée case par case ───────────────────────────────
  const doRoll = useCallback(async (pid: number, depth: number, runId: number, delayMs = 0) => {
    setTurnState('rolling');
    if (delayMs) { await sleep(delayMs); if (runIdRef.current !== runId) return; }
    // la valeur est tirée AVANT l'animation : le dé roule puis s'arrête pile sur ce chiffre
    const value = 1 + Math.floor(Math.random() * 6);
    const nonce = Date.now();
    setDiceAnim({ value, nonce, settled: false });
    setDiceShow(true);
    metrics.rolls++;
    sfx.dice(stateRef.current.reducedMotion ? 450 : DICE_MS);
    await sleep(stateRef.current.reducedMotion ? 450 : DICE_MS);
    if (runIdRef.current !== runId) return;
    sfx.diceLand();
    setDice(value);
    setDiceAnim({ value, nonce, settled: true });
    const p = stateRef.current.players.find((x) => x.id === pid);
    if (p) addLog(`${p.name} lance le dé : ${value}.`, p.color, pid);
    await sleep(750); // le chiffre reste bien visible avant de choisir la case
    setDiceShow(false);
    if (runIdRef.current !== runId) return;
    depthRef.current = depth;
    await runMove(value, pid, runId, depth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addLog]);

  /** Lancer + déplacement + résolution : point d'entrée de chaque tour rejoué. */
  const rollAndMove = useCallback((pid: number, depth: number, delayMs = 0) => {
    const runId = ++runIdRef.current;
    void doRoll(pid, depth, runId, delayMs);
  }, [doRoll]);

  const runMove = useCallback(async (steps: number, pid: number, runId: number, depth: number, viaCard = false) => {
    setTurnState('moving');
    const from = stateRef.current.players.find((x) => x.id === pid)?.position ?? HUB;
    const targets: PickTarget[] = [...reachableTargets(from, steps, hasAllPartsFor(pid)).entries()]
      .map(([id, path]) => ({ id, path }));
    if (targets.length === 0) {
      addLog('Aucune case atteignable avec ce dé — le tour passe.', '#6B7394', pid);
      advanceTurn();
      return;
    }
    let chosen = targets[0];
    // camembert complet : on peut aussi rester sur place et passer son tour
    const canPass = hasAllPartsFor(pid) && !viaCard;
    if (targets.length > 1 || canPass) {
      // les cases possibles brillent sur le plateau (2D ou 3D) : le joueur touche directement la sienne
      const id = await new Promise<number | null>((resolve) => {
        setPick({
          pid, steps, targets, canPass,
          resolve: (picked) => { setPick(null); resolve(runIdRef.current === runId ? picked : null); },
        });
      });
      if (id === null || runIdRef.current !== runId) return;
      if (id === PASS_ID) {
        const pp = stateRef.current.players.find((x) => x.id === pid);
        addLog(`${pp?.name ?? ''} reste sur sa case et passe son tour.`, '#6B7394', pid);
        advanceTurn();
        return;
      }
      chosen = targets.find((t) => t.id === id) ?? targets[0];
    } else {
      await sleep(200);
    }
    for (const step of chosen.path) {
      if (runIdRef.current !== runId) return;
      movePlayer(pid, step);
      sfx.tick();
      await sleep(STEP_MS);
    }
    if (runIdRef.current !== runId) return;
    await sleep(140);
    await resolveLanding(chosen.id, pid, viaCard, runId, depth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasAllPartsFor, movePlayer, addLog, advanceTurn]);

  /** Recul case par case (cartes désavantage Sabr / Long détour).
   *  C'est une punition : on recule, on ne traverse jamais le centre, et on ne répond à
   *  AUCUNE question sur la case d'arrivée (sinon le malus deviendrait une chance de gagner). */
  const runBack = useCallback(async (steps: number, pid: number, runId: number, _depth: number, _viaCard: boolean) => {
    setTurnState('moving');
    let from = stateRef.current.players.find((x) => x.id === pid)?.position ?? HUB;
    for (let k = 0; k < steps; k++) {
      const target = backwardStep(from, false);
      if (target === from) break;
      from = target;
      movePlayer(pid, from);
      sfx.tick();
      await sleep(STEP_MS);
      if (runIdRef.current !== runId) return;
    }
    await sleep(140);
    if (runIdRef.current !== runId) return;
    const p = stateRef.current.players.find((x) => x.id === pid);
    addLog(`${p?.name ?? ''} reste sur cette case, pas de question : le tour passe.`, '#6B7394', pid);
    advanceTurn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movePlayer, addLog, advanceTurn]);

  const resolveLanding = useCallback(async (nodeId: number, pid: number, viaCard: boolean, runId: number, depth: number) => {
    setTurnState('resolving');
    const p = stateRef.current.players.find((x) => x.id === pid);
    if (!p) return;
    if (nodeId === HUB) {
      // entrée au centre : fromages complets + compte exact — question finale
      metrics.centerAttempts++;
      addLog(`${p.name} entre au CENTRE au compte exact — question finale !`, '#A86F00', pid);
      await sleep(500);
      if (runIdRef.current !== runId) return;
      await hubFinalFlow(pid, runId);
      return;
    }
    const node = nodeById(nodeId);
    if (!node) { advanceTurn(); return; }
    if (node.kind === 'rollagain') {
      if (depth + 1 >= MAX_EXTRA_ROLLS) {
        addLog('Trop de lancers bonus d\u2019affilée — le tour passe.', '#6B7394', pid);
        advanceTurn();
        return;
      }
      addLog(`${p.name} tombe sur Rejouez — nouveau lancer !`, '#A86F00', pid);
      await sleep(700);
      if (runIdRef.current !== runId) return;
      await doRoll(pid, depth + 1, runId);
      return;
    }
    if (node.kind === 'avantage') {
      if (viaCard) {
        // pas de carte en cascade : la case avantage agit alors comme case couleur
        openQuestion(node.cat, 'cell', pid);
        return;
      }
      addLog(`${p.name} tombe sur une case AVANTAGE (${catName(node.cat)}).`, '#FFC21A', pid, node.cat);
      const ans = await askChoice(
        `Case AVANTAGE · ${p.name}`,
        `Question ${catName(node.cat)}. Juste : une carte AVANTAGE. Faux : une carte DÉSAVANTAGE (un malus). Ou passez sans risque.`,
        [
          { id: 'answer', label: 'Je réponds', sub: 'Carte avantage si c’est juste, désavantage si c’est faux', color: node.cat },
          { id: 'pass', label: 'Je passe', sub: 'Pas de carte, le tour passe', color: '#B9BFD3' },
        ],
        runId,
      );
      if (!ans || runIdRef.current !== runId) return;
      if (ans === 'pass') {
        addLog(`${p.name} préfère passer (pas de carte).`, '#6B7394', pid);
        advanceTurn();
        return;
      }
      cardCtxRef.current = { runId, depth, nodeCat: node.cat };
      openQuestion(node.cat, 'avantage', pid);
      return;
    }
    if (node.kind === 'duel') {
      // case DUEL (3 sur le plateau, aux places des cases Showdown) : l'attaquant choisit son adversaire — explosion VS
      addLog(`${p.name} tombe sur une case DUEL (${catName(node.cat)}) !`, '#B5533C', pid, node.cat);
      await sleep(650);
      if (runIdRef.current !== runId) return;
      startDuel(node.cat, pid);
      return;
    }
    openQuestion(node.cat, node.kind === 'head' ? 'head' : 'cell', pid);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addLog, advanceTurn, openQuestion, doRoll, startDuel, catName, askChoice]);

  /** Question finale : catégorie choisie par le joueur suivant (règle Trivial Pursuit). */
  const hubFinalFlow = useCallback(async (pid: number, runId: number) => {
    const st = stateRef.current;
    const ps = st.players;
    const idx = ps.findIndex((x) => x.id === pid);
    if (st.opts.mode !== 'cooperatif' && ps.length > 1) {
      const chooser = ps[(idx + 1) % ps.length];
      const answerer = ps[idx];
      const cat = await askChoice(
        ps.length > 2 ? `Les adversaires de ${answerer.name} choisissent !` : `C'est ${chooser.name} qui choisit !`,
        `${ps.filter((x) => x.id !== pid).map((x) => x.name).join(', ')} : mettez-vous d'accord sur le thème de la question finale de ${answerer.name}. S'il répond juste, il gagne la partie.`,
        CAT_KEYS.map((c) => ({ id: c, label: catName(c), color: c })),
        runId,
      );
      if (!cat || runIdRef.current !== runId) return;
      openQuestion(cat, 'final', pid);
    } else {
      openQuestion(randCat(), 'final', pid);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askChoice, openQuestion]);

  // ─── cartes AVANTAGE / DÉSAVANTAGE (cases avantage) ─────────────────────────
  const drawCardFor = useCallback((tone: 'good' | 'bad', pid: number) => {
    const card = takeFromDeck(tone);
    metrics.cardsDrawn++;
    const p = stateRef.current.players.find((x) => x.id === pid);
    setModal({ kind: 'card', card, playerName: p?.name ?? '' });
    addLog(`${p?.name ?? ''} tire une carte ${tone === 'good' ? 'AVANTAGE' : 'DÉSAVANTAGE'} : ${card.title} — ${card.desc}`, tone === 'good' ? '#2E8B57' : '#D81B60', pid);
  }, [takeFromDeck, addLog]);

  /** Applique une carte. fromHand = carte gardée et jouée au début de son tour : le joueur garde
   *  ensuite son lancer (sauf cartes qui déplacent ou lancent un duel, qui remplacent le lancer). */
  const applyCard = useCallback(async (card: EventCard, pid: number, fromHand = false) => {
    const finish = () => {
      if (fromHand) { setTurnState('idle'); return; }
      const ctx = cardCtxRef.current;
      if (ctx.replay) {
        // bonne réponse sur case AVANTAGE : comme toute bonne réponse, on rejoue
        cardCtxRef.current = { ...ctx, replay: false };
        addLog(`${stateRef.current.players.find((x) => x.id === pid)?.name ?? ''} rejoue (bonne réponse) !`, '#2E8B57', pid);
        rollAndMove(pid, ctx.depth + 1, stateRef.current.reducedMotion ? 0 : 700);
        return;
      }
      advanceTurn();
    };
    const st = stateRef.current;
    const p = st.players.find((x) => x.id === pid);
    if (!p) return;
    const coop = st.opts.mode === 'cooperatif';
    if (card.tone === 'bad' && coop) {
      addLog(`Mode coopératif : « ${card.title} » se transforme en bonus (+1 savoir pour tous).`, '#2E7D5B', pid);
      givePoint(pid);
      finish();
      return;
    }
    const { runId, depth, nodeCat } = cardCtxRef.current;
    const myIdx = st.players.findIndex((x) => x.id === pid);
    const nextP = st.players[(myIdx + 1) % st.players.length];
    const prevP = st.players[(myIdx - 1 + st.players.length) % st.players.length];
    switch (card.effect) {
      case 'rejouer': {
        if (depth + 1 >= MAX_EXTRA_ROLLS) { finish(); break; }
        addLog(`${p.name} rejoue immédiatement !`, '#A86F00', pid);
        runIdRef.current++;
        await doRoll(pid, depth + 1, runIdRef.current);
        break;
      }
      case 'forward2': {
        addLog(`Baraka ! ${p.name} avance de 2 cases supplémentaires.`, '#2E8B57', pid);
        await runMove(2, pid, runId, depth, true);
        break;
      }
      case 'back2': {
        addLog(`Sabr… ${p.name} recule de 2 cases.`, '#D81B60', pid);
        await runBack(2, pid, runId, depth, true);
        break;
      }
      case 'back3': {
        addLog(`Long détour : ${p.name} recule de 3 cases.`, '#D81B60', pid);
        await runBack(3, pid, runId, depth, true);
        break;
      }
      case 'lose_joker': {
        if (p.jokers.length === 0) {
          addLog(`${p.name} n'a aucun joker à perdre — la carte passe.`, '#6B7394', pid);
        } else {
          const lostJ = p.jokers[p.jokers.length - 1];
          consumeJoker(pid, lostJ.kind);
          addLog(`${p.name} perd son joker ${lostJ.label}.`, '#D81B60', pid);
        }
        finish();
        break;
      }
      case 'lose_points': {
        setPlayers((ps) => ps.map((x) => (x.id === pid ? { ...x, points: Math.max(0, x.points - 2) } : x)));
        addLog(`${p.name} perd 2 points de savoir.`, '#D81B60', pid);
        finish();
        break;
      }
      case 'free_wedge': {
        const candidates = CAT_KEYS.filter((c) => !sectorPartOwned(c, pid));
        if (candidates.length === 0) {
          addLog(`${p.name} a déjà tous les fromages disponibles : +2 savoir !`, '#2E8B57', pid);
          givePoint(pid); givePoint(pid);
          finish();
          break;
        }
        const picked = await askChoice(
          `Quel fromage pour ${p.name} ?`,
          'Carte Ilm offert — choisissez la couleur du fromage',
          candidates.map((c) => ({ id: c, label: catName(c), color: c })),
          runId,
        );
        if (!picked) { finish(); break; }
        if (st.opts.mode === 'cooperatif') {
          giveCollectivePart(picked);
          addLog(`La part ${catName(picked)} rejoint le camembert collectif !`, '#2E7D5B', pid, picked);
        } else {
          givePart(pid, picked);
          addLog(`${p.name} reçoit le fromage ${catName(picked)} !`, '#2E8B57', pid, picked);
        }
        finish();
        break;
      }
      case 'lose_wedge': {
        const owned = ownedCatsFor(pid);
        if (owned.length === 0) {
          addLog(`${p.name} n'a aucun fromage à rendre — la carte passe.`, '#6B7394', pid);
          finish();
          break;
        }
        const picked = await askChoice(
          `${p.name} rend un fromage`,
          'Carte Petit oubli — choisissez lequel retirer',
          owned.map((c) => ({ id: c, label: catName(c), color: c })),
          runId,
        );
        if (!picked) { finish(); break; }
        if (st.opts.mode === 'cooperatif') {
          setCollectiveParts((cp) => ({ ...cp, [picked]: false }));
          addLog(`La part ${catName(picked)} repart en jeu — il faudra la regagner.`, '#D81B60', pid, picked);
        } else {
          // en équipe, la part se retire du coéquipier qui la détient
          const holder = st.opts.mode === 'equipe'
            ? st.players.find((x) => x.id % 2 === pid % 2 && x.parts[picked])
            : p;
          if (holder) removePart(holder.id, picked);
          addLog(`${p.name} rend le fromage ${catName(picked)}.`, '#D81B60', pid, picked);
        }
        finish();
        break;
      }
      case 'steal_next': {
        const owned = CAT_KEYS.filter((c) => nextP.parts[c]);
        if (owned.length === 0) {
          addLog(`${nextP.name} n'a aucun fromage à prendre — la carte passe.`, '#6B7394', pid);
          finish();
          break;
        }
        // le joueur choisit LE fromage qui l'arrange (priorité à ceux qu'il n'a pas)
        const picked = await askChoice(
          `Quel fromage prendre à ${nextP.name} ?`,
          'Carte Émir du savoir : choisissez le fromage qui vous arrange',
          owned.map((c) => ({ id: c, label: catName(c), sub: p.parts[c] ? 'Vous l’avez déjà' : 'Il vous manque !', color: c })),
          runId,
        );
        if (!picked) { finish(); break; }
        const stolen = picked;
        metrics.partsStolen++;
        addLog(`${p.name} prend le fromage ${catName(stolen)} de ${nextP.name} !`, '#B5533C', pid, stolen);
        await new Promise<void>((res) => stealPart(p, nextP, stolen, res));
        finish();
        break;
      }
      case 'hub_anchor': {
        // carte passive : rien à jouer, elle se déclenche seule à la question finale ratée
        setPlayers((ps) => ps.map((x) => (x.id === pid ? { ...x, hubAnchor: true } : x)));
        addLog(`${p.name} garde « Ancrage au centre » : elle s'activera toute seule s'il rate la question finale.`, '#2E8B57', pid);
        finish();
        break;
      }
      case 'joker_hint':
      case 'joker_fifty':
      case 'joker_second': {
        const kind: JokerKind = card.effect === 'joker_hint' ? 'hint' : card.effect === 'joker_fifty' ? 'fifty' : 'second';
        metrics.jokersDrawn++;
        giveJoker(pid, { kind, label: JOKERS[kind].label, desc: JOKERS[kind].desc });
        addLog(`${p.name} reçoit un joker : ${JOKERS[kind].label}.`, '#A86F00', pid);
        finish();
        break;
      }
      case 'freeze_next': {
        setPlayers((ps) => ps.map((x) => (x.id === nextP.id ? { ...x, skipNext: true } : x)));
        addLog(`${nextP.name} passera son prochain tour (Trêve).`, '#D81B60', pid);
        finish();
        break;
      }
      case 'bonus_points': {
        givePoint(pid); givePoint(pid);
        finish();
        break;
      }
      case 'goto_head': {
        const picked = await askChoice(
          `Raccourci pour ${p.name}`,
          'Choisissez la case fromage où aller : vous répondez à sa question',
          CAT_KEYS.map((c) => ({ id: c, label: catName(c), sub: sectorPartOwned(c, pid) ? 'Déjà gagné' : 'Il vous manque !', color: c })),
          runId,
        );
        if (!picked) { finish(); break; }
        const head = NODES.find((n) => n.kind === 'head' && n.cat === picked);
        if (!head) { finish(); break; }
        setTurnState('moving');
        movePlayer(pid, head.id);
        addLog(`${p.name} prend un raccourci vers la case fromage ${catName(picked)} !`, '#2E8B57', pid, picked);
        await sleep(600);
        if (runIdRef.current !== runId) return;
        setTurnState('resolving');
        openQuestion(picked, 'head', pid);
        break;
      }
      case 'skip_self': {
        setPlayers((ps) => ps.map((x) => (x.id === pid ? { ...x, skipNext: true } : x)));
        addLog(`${p.name} passera son prochain tour (Pause).`, '#D81B60', pid);
        finish();
        break;
      }
      case 'swap_prev': {
        const prevPos = prevP.position;
        setPlayers((ps) => ps.map((x) => {
          if (x.id === pid) return { ...x, position: prevPos };
          if (x.id === prevP.id) return { ...x, position: p.position };
          return x;
        }));
        addLog(`${p.name} échange de places avec ${prevP.name} !`, '#A86F00', pid);
        finish();
        break;
      }
      case 'all_back': {
        const moves: { id: number; to: number }[] = [];
        for (const x of st.players) {
          if (x.id === pid) continue;
          const to = backwardStep(x.position, hasAllPartsFor(x.id));
          if (to !== x.position) moves.push({ id: x.id, to });
        }
        if (moves.length > 0) {
          setPlayers((ps) => ps.map((x) => {
            const m = moves.find((mm) => mm.id === x.id);
            return m ? { ...x, position: m.to } : x;
          }));
          addLog(`Retard collectif : ${moves.length} joueur(s) reculent d'une case.`, '#A86F00', pid);
        } else {
          addLog('Personne ne peut reculer — la carte passe.', '#6B7394', pid);
        }
        finish();
        break;
      }
      case 'duel': {
        if (st.players.length < 2) {
          addLog('Pas d\u2019adversaire à défier — la carte devient une question.', '#6B7394', pid);
          openQuestion(nodeCat, 'cell', pid);
          break;
        }
        let duelCat = nodeCat;
        if (!duelCat) {
          const c = await askChoice(`Défi de ${p.name}`, 'Choisissez la couleur du duel', CAT_KEYS.map((k) => ({ id: k, label: catName(k), color: k })), runId);
          if (!c) { finish(); break; }
          duelCat = c;
        }
        startDuel(duelCat, pid);
        break;
      }
      default:
        finish();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addLog, advanceTurn, givePoint, givePart, giveCollectivePart, removePart, giveJoker, consumeJoker, movePlayer, runMove, runBack, askChoice, catName, sectorPartOwned, ownedCatsFor, hasAllPartsFor, doRoll, rollAndMove, startDuel, openQuestion, queueTutorial]);

  // test (développement seulement) : window.__alilmTest.card('detour', pid) applique une carte
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    const w = window as unknown as { __alilmTest?: Record<string, unknown> };
    w.__alilmTest = { ...(w.__alilmTest ?? {}), card: (id: string, pid: number) => {
      const c = cardById(id); if (!c) return 'carte inconnue';
      cardCtxRef.current = { runId: ++runIdRef.current, depth: 0, nodeCat: '' };
      void applyCard(c, pid);
    } };
  }, [applyCard]);

  // ─── actions du tour ───────────────────────────────────────────────────────
  const rollDice = useCallback(() => {
    if (!cur || turnState !== 'idle' || turnClickTooSoon()) return;
    if (cur.skipNext) {
      setPlayers((ps) => ps.map((p) => (p.id === cur.id ? { ...p, skipNext: false } : p)));
      addLog(`${cur.name} passe son tour (carte Pause ou Trêve).`, '#6B7394', cur.id);
      advanceTurn();
      return;
    }
    if (!tut.dice) {
      setTut((t) => ({ ...t, dice: true }));
      queueTutorial(
        () => rollAndMove(cur.id, 0),
        'Premier dé',
        "Chaque tour : lancez le dé. Les cases que vous pouvez atteindre BRILLENT sur le plateau : touchez celle où vous voulez aller. Chaque bonne réponse rapporte le fromage de la couleur de la question (et vous rejouez). Case AVANTAGE : répondez (carte avantage si juste, désavantage si faux) ou passez. Case DUEL : choisissez un adversaire, même question pour les deux, le fromage de la couleur est en jeu. Case REJOUE : relancez le dé. Les 6 fromages réunis, revenez au CENTRE au compte exact pour la question finale !",
      );
      return;
    }
    rollAndMove(cur.id, 0);
  }, [cur, turnState, tut.dice, queueTutorial, addLog, advanceTurn]);

  /** Déjà au CENTRE avec le camembert complet (ex. renvoyé au centre) : pas de dé,
   *  les adversaires choisissent directement le thème de la question finale. */
  const finalFromHub = useCallback(() => {
    if (!cur || turnState !== 'idle' || turnClickTooSoon()) return;
    const runId = ++runIdRef.current;
    depthRef.current = 0;
    setTurnState('resolving');
    metrics.centerAttempts++;
    addLog(`${cur.name} est déjà au CENTRE avec tous ses fromages : question finale, sans lancer le dé !`, '#A86F00', cur.id);
    void hubFinalFlow(cur.id, runId);
  }, [cur, turnState, addLog, hubFinalFlow]);

  const atHubReady = !!cur && cur.position === HUB && hasAllParts && !cur.skipNext && !cur.mustLeaveHub;

  // ─── callbacks des modales ─────────────────────────────────────────────────
  const onQuestionResolve = (correct: boolean, _timedOut: boolean) => {
    if (!modal || modal.kind !== 'question' || !cur || modalRef.current !== modal) return;
    const { reason, category } = modal;
    const qid = modal.question.id;
    setModal(null);
    if (correct) {
      metrics.correct++;
      if (reason === 'final') metrics.centerWins++;
    } else {
      metrics.wrong++;
    }
    if (_timedOut) metrics.timeOuts++;
    // journal pédagogique : chaque question se rejoue depuis le journal (retour familles / enseignant)
    addLog(`${cur.name} — ${catName(category)} · ${qid} : ${correct ? 'réponse juste' : _timedOut ? 'temps écoulé' : 'réponse fausse'}`, correct ? '#2E8B57' : '#D81B60', cur.id, category);

    if (reason === 'final') {
      if (correct) {
        givePoint(cur.id);
        // marathon : la question finale exige 2 questions réussies d'affilée
        if (opts.marathon && opts.mode === 'classique' && finalSteps === 0) {
          setFinalSteps(1);
          addLog(`${cur.name} valide la première étape du marathon — encore une !`, '#A86F00', cur.id);
          void (async () => {
            const st = stateRef.current;
            const ps = st.players;
            const idx = ps.findIndex((x) => x.id === cur.id);
            if (st.opts.mode !== 'cooperatif' && ps.length > 1) {
              const chooser = ps[(idx + 1) % ps.length];
              const cat2 = await askChoice(
                `C'est ${chooser.name} qui choisit !`,
                'Deuxième étape du marathon — catégorie de la dernière question',
                CAT_KEYS.map((c) => ({ id: c, label: catName(c), color: c })),
                runIdRef.current,
              );
              if (!cat2) { advanceTurn(); return; }
              openQuestion(cat2, 'final', cur.id);
            } else {
              openQuestion(CAT_KEYS[Math.floor(Math.random() * CAT_KEYS.length)], 'final', cur.id);
            }
          })();
          return;
        }
        addLog(`${cur.name} remporte la question finale — victoire !`, '#2E8B57', cur.id);
        finalizeMetrics(cur.id, players);
        setWinnerId(cur.id);
        setWinnerMeta(opts.mode === 'cooperatif'
          ? { kind: 'coop-win' }
          : opts.mode === 'equipe' ? { kind: 'equipe', team: (teamOf(cur.id) === 0 ? 0 : 1) } : { kind: 'solo' });
        setPhase('winner');
        return;
      }
      // échec à la question finale : il faut ressortir du centre et revenir au compte exact
      setFinalSteps(0);
      if (cur.hubAnchor) {
        // carte « Ancrage au centre » : s'active automatiquement, une seule fois
        setPlayers((ps) => ps.map((p) => (p.id === cur.id ? { ...p, hubAnchor: false, mustLeaveHub: false } : p)));
        addLog(`${cur.name} rate la question finale, mais sa carte « Ancrage au centre » s'active : il reste au centre et retentera au prochain tour.`, '#2E8B57', cur.id);
        advanceTurn();
        return;
      }
      setPlayers((ps) => ps.map((p) => (p.id === cur.id ? { ...p, mustLeaveHub: true } : p)));
      addLog(`${cur.name} rate la question finale — il faudra ressortir et revenir au compte exact.`, '#D81B60', cur.id);
      advanceTurn();
      return;
    }

    if (reason === 'avantage') {
      // case avantage : juste = carte AVANTAGE puis on rejoue, faux = carte DÉSAVANTAGE
      cardCtxRef.current = { ...cardCtxRef.current, depth: depthRef.current, replay: correct };
      // bonne réponse : le fromage de la couleur (comme partout) ET une carte avantage
      if (correct) {
        givePoint(cur.id);
        if (!sectorPartOwned(category, cur.id)) {
          if (opts.mode === 'cooperatif') giveCollectivePart(category); else givePart(cur.id, category);
          addLog(`${cur.name} gagne le fromage ${catName(category)} !`, CATEGORY_TEXT[category] ?? CATEGORY_COLORS[category], cur.id);
        }
      }
      if (correct && !opts.reducedMotion && !sectorPartOwned(category, cur.id)) {
        // la carte arrive après le vol du fromage
        const rid = runIdRef.current;
        setTimeout(() => { if (runIdRef.current === rid && stateRef.current.players.some((p) => p.id === cur.id)) drawCardFor('good', cur.id); }, 2000);
      } else {
        drawCardFor(correct ? 'good' : 'bad', cur.id);
      }
      return;
    }

    let wonWedge = false;
    if (correct) {
      givePoint(cur.id);
      // règle de Yassin : CHAQUE bonne réponse rapporte le fromage de la couleur de la question (s'il manque)
      if (reason === 'head' || reason === 'cell') {
        if (!sectorPartOwned(category, cur.id)) {
          wonWedge = true;
          if (opts.mode === 'cooperatif') {
            giveCollectivePart(category);
            addLog(`Le fromage ${catName(category)} est gagné pour TOUTE l'équipe ! (${coopCount + 1}/6)`, CATEGORY_TEXT[category] ?? CATEGORY_COLORS[category], cur.id);
          } else {
            givePart(cur.id, category);
            addLog(`${cur.name} gagne le fromage ${catName(category)} !`, CATEGORY_TEXT[category] ?? CATEGORY_COLORS[category], cur.id);
          }
        } else {
          addLog(`${cur.name} répond juste — fromage ${catName(category)} déjà gagné, on rejoue !`, '#2E8B57', cur.id);
          showOk(`Bonne réponse ! Fromage ${catName(category)} déjà dans ton camembert : rejoue !`, CATEGORY_COLORS[category]);
        }
      } else {
        addLog(`${cur.name} répond juste (+1 savoir).`, '#2E8B57', cur.id);
      }
      // règle Trivial Pursuit : bonne réponse = on rejoue immédiatement
      if (finalSteps === 0) {
        // on laisse le fromage voler jusqu'au camembert avant de relancer
        rollAndMove(cur.id, depthRef.current + 1, opts.reducedMotion ? 0 : wonWedge ? 2000 : 1300);
        return;
      }
    } else {
      // mauvaise réponse : le tour passe (pas de pénalité de déplacement)
      addLog(`${cur.name} passe la main.`, '#6B7394', cur.id);
    }
    advanceTurn();
  };

  /** Question du duel, tirée quand l'attaquant choisit le thème (niveau de l'attaquant). */
  const duelQuestion = (category: string, attackerId: number): Question | null => {
    const lvl = players.find((p) => p.id === attackerId)?.level ?? 'intermediaire';
    const q = pickQuestion(category, lvl, usedRef.current, customQs);
    if (q) { markUsed(q.id); metrics.questions++; }
    return q;
  };

  const onDuelResolve = (defenderId: number, attackerOk: boolean, defenderOk: boolean, category: string) => {
    if (!modal || modal.kind !== 'duel' || !cur || modalRef.current !== modal) return;
    const attacker = players.find((p) => p.id === modal.attackerId);
    const defender = players.find((p) => p.id === defenderId);
    setModal(null);
    if (!attacker || !defender) { advanceTurn(); return; }
    metrics.duels++;
    if (attackerOk) givePoint(attacker.id);
    if (defenderOk) givePoint(defender.id);

    // enjeux sur la couleur du duel : juste = on gagne (ou garde) le fromage, faux = on le perd si on l'avait
    const aHas = !!attacker.parts[category];
    const dHas = !!defender.parts[category];
    const stakes = duelStakes(aHas, dHas, attackerOk, defenderOk);
    // l'un perd le fromage que l'autre gagne : c'est un vol (bagarre)
    const duelThief = stakes.attackerGain && stakes.defenderLose ? attacker : stakes.defenderGain && stakes.attackerLose ? defender : null;
    const duelVictim = duelThief === attacker ? defender : duelThief === defender ? attacker : null;
    if (duelThief && duelVictim) {
      addLog(`${duelThief.name} récupère le fromage ${catName(category)} de ${duelVictim.name} !`, '#B5533C', duelThief.id, category);
    }
    // les fromages changent tout de suite, sans le vol du fromage vers le camembert :
    // c'est la scène du duel (16 issues) qui montre ce qui se passe
    for (const [pl, gain, lose] of [[attacker, stakes.attackerGain, stakes.attackerLose], [defender, stakes.defenderGain, stakes.defenderLose]] as const) {
      if (lose) {
        removePart(pl.id, category, true);
        metrics.partsStolen++;
        if (!duelThief) addLog(`${pl.name} perd le fromage ${catName(category)} !`, '#D81B60', pl.id, category);
      }
      if (gain) {
        givePart(pl.id, category, true);
        if (!duelThief) addLog(`${pl.name} gagne le fromage ${catName(category)} du duel !`, '#2E8B57', pl.id, category);
      }
    }

    if (attackerOk && !defenderOk) {
      setPlayers((ps) => ps.map((p) => (p.id === attacker.id ? { ...p, duelsWon: p.duelsWon + 1 } : p)));
      addLog(`${attacker.name} remporte le duel contre ${defender.name} !`, '#B5533C', attacker.id, category);
    } else if (!attackerOk && defenderOk) {
      setPlayers((ps) => ps.map((p) => (p.id === defender.id ? { ...p, duelsWon: p.duelsWon + 1 } : p)));
      addLog(`${defender.name} remporte le duel contre ${attacker.name} !`, '#2E8B57', defender.id, category);
    } else if (attackerOk && defenderOk) {
      addLog('Duel équilibré : les deux joueurs ont trouvé (+1 savoir chacun).', '#6B7394');
    } else {
      addLog('Duel manqué : personne n\u2019a trouvé.', '#6B7394');
    }
    // l'attaquant qui gagne le duel (juste, défenseur faux) rejoue
    const attackerWon = attackerOk && !defenderOk;
    const afterDuel = () => {
      if (attackerWon) {
        addLog(`${attacker.name} a gagné son duel : il rejoue !`, '#2E8B57', attacker.id);
        rollAndMove(attacker.id, depthRef.current + 1, opts.reducedMotion ? 0 : 500);
      } else advanceTurn();
    };
    if (opts.reducedMotion) { afterDuel(); return; }
    setDuelFx({ after: afterDuel,
      key: Date.now() + Math.random(), spec: duelScene(aHas, dHas, attackerOk, defenderOk), cat: category,
      aId: attacker.id, dId: defender.id, aParts: { ...attacker.parts }, dParts: { ...defender.parts },
    });
  };

  const onJokerClose = () => {
    if (modal?.kind !== 'joker' || modalRef.current !== modal) return;
    setModal(null);
    advanceTurn();
  };

  /** « Utiliser maintenant » (carte tirée ou carte de la main). */
  const onCardUse = () => {
    if (!modal || modal.kind !== 'card' || !cur || modalRef.current !== modal) return;
    const { card, fromHand } = modal;
    setModal(null);
    if (fromHand) {
      // carte jouée depuis la main : nouveau contexte, le joueur n'a pas encore lancé le dé
      setPlayers((ps) => ps.map((p) => {
        if (p.id !== cur.id) return p;
        const cards = [...(p.cards ?? [])];
        const i = cards.indexOf(card.id);
        if (i >= 0) cards.splice(i, 1);
        return { ...p, cards };
      }));
      addLog(`${cur.name} joue sa carte gardée : ${card.title}.`, '#2E8B57', cur.id);
      setTurnState('resolving');
      const runId = ++runIdRef.current;
      cardCtxRef.current = { runId, depth: 0, nodeCat: nodeById(cur.position)?.cat ?? '' };
    }
    void applyCard(card, cur.id, !!fromHand);
  };

  /** « Plus tard » : la carte avantage rejoint la main du joueur (ou y reste). */
  const onCardLater = () => {
    if (!modal || modal.kind !== 'card' || !cur || modalRef.current !== modal) return;
    const { card, fromHand } = modal;
    setModal(null);
    if (fromHand) return; // on referme simplement : la carte reste dans la main
    setPlayers((ps) => ps.map((p) => (p.id === cur.id ? { ...p, cards: [...(p.cards ?? []), card.id] } : p)));
    addLog(`${cur.name} garde la carte « ${card.title} » pour plus tard.`, '#2E8B57', cur.id);
    const ctx = cardCtxRef.current;
    if (ctx.replay) {
      cardCtxRef.current = { ...ctx, replay: false };
      addLog(`${cur.name} rejoue (bonne réponse) !`, '#2E8B57', cur.id);
      rollAndMove(cur.id, ctx.depth + 1, opts.reducedMotion ? 0 : 700);
      return;
    }
    advanceTurn();
  };

  /** Clic sur une carte gardée (panneau joueur), seulement à son tour avant de lancer le dé. */
  const openHandCard = (cardId: string) => {
    if (!cur || turnState !== 'idle' || modal) return;
    setModal({ kind: 'card', card: cardById(cardId), playerName: cur.name, fromHand: true });
  };

  const onWedgeDone = useCallback(() => setWedgeFx((q) => q.slice(1)), []);

  // pendant l'animation, la part n'apparaît pas encore dans le camembert : elle y « tombe » à l'arrivée
  const displayPlayers = useMemo(() => {
    if (wedgeFx.length === 0) return players;
    return players.map((p) => {
      const pend = wedgeFx.filter((f) => f.pid === p.id);
      if (!pend.length) return p;
      const parts = { ...p.parts };
      pend.forEach((f) => { parts[f.cat] = false; });
      return { ...p, parts };
    });
  }, [players, wedgeFx]);
  // ── classement en direct : surnoms, couronne du 1er, animation quand l'ordre change ──
  const rankOn = opts.mode !== 'cooperatif';
  // ordre d'arrivée à chaque score : à égalité parfaite, le premier arrivé reste devant
  const sinceMemo = useRef(new Map<number, { score: number; at: number }>());
  const sinceCounter = useRef({ n: 0 });
  const ranking = useMemo<Standing[]>(
    () => (rankOn ? standings(displayPlayers, trackSince(displayPlayers, sinceMemo.current, sinceCounter.current)) : []),
    [displayPlayers, rankOn],
  );
  const titles = useMemo(() => new Map(ranking.map((r) => [r.id, r.title])), [ranking]);
  // couronne = le 1er du classement (dès que quelqu'un a marqué)
  const crownId = phase === 'playing' && ranking.length && ranking[0].title ? ranking[0].id : null;
  const prevRankRef = useRef<Standing[] | null>(null);
  const rankKey = ranking.map((r) => `${r.id}:${r.title}`).join(',');
  useEffect(() => {
    const prev = prevRankRef.current;
    prevRankRef.current = ranking;
    if (phase !== 'playing') { prevRankRef.current = null; return; }
    if (!prev || prev.length !== ranking.length || !ranking.some((r) => r.title)) return;
    const sameSet = prev.every((r) => ranking.some((x) => x.id === r.id));
    const moved = prev.map((r) => r.id).join() !== ranking.map((r) => r.id).join()
      || prev.some((r) => titles.get(r.id) !== r.title);
    if (!sameSet || !moved) return;
    sfx.tick(); // les cartes du panneau de droite glissent à leur nouvelle place
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rankKey, phase]);
  const displayPlayersRanked = useMemo(
    () => {
      const pos = new Map(ranking.map((r, k) => [r.id, k]));
      return displayPlayers.map((p) => ({ ...p, title: titles.get(p.id) ?? null, crown: crownId === p.id, rank: pos.get(p.id) }));
    },
    [displayPlayers, titles, crownId, ranking],
  );

  const displayCollective = useMemo(() => {
    const pend = wedgeFx.filter((f) => f.pid === -2);
    if (!pend.length) return collectiveParts;
    const parts = { ...collectiveParts };
    pend.forEach((f) => { parts[f.cat] = false; });
    return parts;
  }, [collectiveParts, wedgeFx]);

  // ─── rendu ─────────────────────────────────────────────────────────────────
  const categories = bank.categories;
  const catColors = CATEGORY_COLORS;

  if (!booted) {
    return <main className="min-h-screen jeu jeu-bg" aria-busy="true" />;
  }

  if (phase === 'home') {
    return (
      <main className="min-h-screen flex flex-col jeu jeu-bg text-[#1E2340]">
        <div className="flex-1 flex flex-col items-center justify-center px-4 py-10 gap-7">
          <div className="text-center max-w-2xl flex flex-col items-center">
            {/* les 6 mascottes des thèmes */}
            <div className="flex items-end justify-center gap-1 sm:gap-2 mb-2" aria-hidden>
              {SECTOR_CATS.map((c, i) => (
                <span key={c} className="block w-12 h-12 sm:w-16 sm:h-16 animate-[vs-idle_1.8s_ease-in-out_infinite]" style={{ animationDelay: `${i * 0.15}s` }}
                  dangerouslySetInnerHTML={{ __html: mascotStandalone(c) }} />
              ))}
            </div>
            <h1 className="jeu-logo jeu-logo-xl leading-none mb-3">Al-'Ilm</h1>
            <p className="inline-block rounded-full bg-[#E8178A] text-white font-black px-5 py-1.5 border-[3px] border-[#1E2340] shadow-[0_4px_0_#1E2340] -rotate-1 mb-4">
              Le quiz islamique en famille
            </p>
            <p className="text-lg font-extrabold text-[#1E2340] mb-1">Le quiz islamique qui explique.</p>
            <p className="text-sm font-semibold text-[#3D4466] leading-relaxed max-w-xl">
              2000 questions · 6 thèmes · 4 niveaux · 3 cases DUEL, 3 Rejoue et 6 cases AVANTAGE.
              Chaque réponse est expliquée, sourcée et badgée sur 4 niveaux de fiabilité.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 max-w-2xl w-full">
            {([
              ['Classique, Équipes ou Coopératif', 'Grandes tablées, tout-gagnant pour les petits, et une difficulté propre à chaque joueur', '#12A9E8', Dice5],
              ['Mode Professeur', 'Projection plein écran pour la classe + éditeur de vos questions', '#5DBB46', Presentation],
              ['2000 questions et kit imprimable', 'Andalous, océan Indien, tawhid… + plateau et cartes à imprimer', '#F7931E', GraduationCap],
              ['Hors-ligne', 'Installable sur l\u2019écran d\u2019accueil : jouez sans connexion', '#8B2FB8', Sparkles],
            ] as [string, string, string, typeof Dice5][]).map(([title, desc, col, Ic]) => (
              <div key={title} className="jeu-card p-4 flex items-start gap-3">
                <span className="w-11 h-11 rounded-[14px] grid place-items-center shrink-0 border-[3px] border-[#1E2340]" style={{ background: col }}>
                  <Ic size={20} color="#FFFFFF" strokeWidth={2.6} aria-hidden />
                </span>
                <span>
                  <span className="block font-black">{title}</span>
                  <span className="block text-sm font-semibold text-[#4A5275] mt-0.5">{desc}</span>
                </span>
              </div>
            ))}
          </div>

          {hasSave && (
            <button
              onClick={resumeGame}
              className="jeu-btn bg-[#E8178A] text-white text-lg px-8 py-4 min-h-[56px] flex items-center gap-2"
            >
              <Play size={18} aria-hidden /> Reprendre la partie en cours
            </button>
          )}

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => setPhase('setup')}
              className="jeu-btn bg-[#FFD200] text-[#1E2340] text-lg px-10 py-4 min-h-[56px]  transition-colors flex items-center gap-2"
            >
              <Dice5 size={20} aria-hidden /> Démarrer une partie
            </button>
            <button
              onClick={() => setPhase('prof')}
              className="jeu-btn bg-[#5DBB46] text-white px-6 py-4 min-h-[56px] flex items-center gap-2"
            >
              <Presentation size={18} aria-hidden /> Mode Professeur
            </button>
            <button
              onClick={() => setPhase('editor')}
              className="jeu-btn bg-white text-[#1E2340] px-6 py-4 min-h-[56px] flex items-center gap-2"
            >
              <GraduationCap size={18} aria-hidden /> Éditeur de questions
              {customQs.length > 0 && <span className="text-xs bg-[#FFD200] text-[#1E2340] rounded-full px-2 py-0.5">{customQs.length}</span>}
            </button>
          </div>

          <p className="text-xs font-semibold text-[#3D4466] max-w-xl text-center leading-relaxed">
            Hot-seat 2 à 8 joueurs — difficulté propre à chaque joueur. Contenu vérifié contre les
            deux corpus désignés : socle sunnite commun, fiqh jamais tranché, badges Sahih / Établi / Hasan /
            Discuté, sources nominales précises et termes arabes en écriture arabe avec leur phonétique.
          </p>
        </div>
      </main>
    );
  }

  if (phase === 'setup') {
    const cycleSymbol = (i: number) => setSymbols((ss) => ss.map((s, j) => {
      if (j !== i) return s;
      const idx = TOKEN_SYMBOLS.findIndex((t) => t.id === s);
      return TOKEN_SYMBOLS[(idx + 1) % TOKEN_SYMBOLS.length].id;
    }));
    return (
      <main className="min-h-screen flex flex-col jeu jeu-bg text-[#1E2340]">
        <div className="flex-1 w-full max-w-2xl mx-auto px-3 sm:px-4 py-8">
         <div className="jeu-panel px-4 sm:px-7 py-7">
          <h1 className="jeu-logo text-4xl mb-2">Nouvelle partie</h1>
          <p className="text-[#4A5275] mb-8">Hot-seat — 2 à 8 joueurs sur le même appareil, chacun à sa difficulté.</p>

          <section className="mb-8">
            <h2 className="text-base font-black uppercase tracking-wider text-[#1E2340] mb-3">Mode de jeu</h2>
            <div className="grid sm:grid-cols-3 gap-2">
              {([
                ['classique', 'Classique', 'Chacun pour soi'],
                ['equipe', 'Équipes', '2 équipes alternées pour les grandes fêtes'],
                ['cooperatif', 'Coopératif', 'Les petits gagnent tous ensemble'],
              ] as [GameOptions['mode'], string, string][]).map(([m, title, desc]) => (
                <button key={m} onClick={() => {
                  setOpts((o) => ({ ...o, mode: m, ...(m === 'cooperatif' ? { winParts: 6 as const, marathon: false } : {}) }));
                }} aria-pressed={opts.mode === m}
                  className={`text-left rounded-xl border-2 px-4 py-3 min-h-[56px] ${opts.mode === m ? 'border-[#1E2340] bg-[#FFF3B0] shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white'}`}>
                  <p className="font-semibold">{title}</p>
                  <p className="text-xs text-[#4A5275] leading-snug">{desc}</p>
                </button>
              ))}
            </div>
            {opts.mode === 'equipe' && (
              <p className="text-xs text-[#A86F00] mt-2 bg-[#FFD200]/25 border-2 border-[#1E2340]/30 rounded-lg px-3 py-2">
                Les sièges alternent : joueurs 1, 3, 5… en Équipe A — joueurs 2, 4, 6… en Équipe B.
                Les parts de l'équipe se comptent en commun ; l'équipe qui valide le retour au centre gagne pour tous.
              </p>
            )}
            {opts.mode === 'cooperatif' && (
              <p className="text-xs text-[#2E7D5B] mt-2 bg-[#4A7C6F]/10 border-2 border-[#4A7C6F]/40 rounded-lg px-3 py-2">
                Format 6 parts collectives imposé. Une bonne réponse d'un joueur rapporte le fromage à TOUTE
                l'équipe ; les cartes désagréables se transforment en bonus. Les 6 fromages réunis, retour au
                centre au compte exact — tout le monde gagne, sans aucune défaite.
              </p>
            )}
          </section>

          <section className="mb-8">
            <h2 className="text-base font-black uppercase tracking-wider text-[#1E2340] mb-3">Joueurs</h2>
            <div className="flex gap-2 mb-4">
              {Array.from({ length: MAX_PLAYERS - 1 }, (_, k) => k + 2).map((n) => (
                <button key={n} onClick={() => setPlayerCount(n)}
                  className={`w-12 h-12 rounded-xl border-2 font-bold min-h-[48px] ${playerCount === n ? 'border-[#1E2340] bg-[#FFD200] text-[#1E2340] font-black shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white text-[#4A5275]'}`}
                  aria-pressed={playerCount === n}>
                  {n}
                </button>
              ))}
            </div>
            <div className="grid gap-2">
              {Array.from({ length: playerCount }).map((_, i) => {
                const SymIcon = symbolIcon(symbols[i]).Icon;
                return (
                  <div key={i} className="rounded-xl border-2 border-[#1E2340]/25 bg-white px-3 py-3">
                    <div className="flex items-center gap-3">
                      <button
                        onClick={() => setColors((cs) => cs.map((c, j) => (j === i ? PLAYER_COLORS[(PLAYER_COLORS.indexOf(c) + 1) % PLAYER_COLORS.length] : c)))}
                        className="w-8 h-8 rounded-full shrink-0 border-2 border-[#1E2340]/20 hover:border-[#1E2340] transition-colors"
                        style={{ background: colors[i] }}
                        aria-label={`Changer la couleur du joueur ${i + 1}`}
                        title="Changer la couleur du pion"
                      />
                      <button
                        onClick={() => cycleSymbol(i)}
                        className="w-8 h-8 rounded-full shrink-0 border-2 border-[#1E2340]/20 bg-white grid place-items-center hover:border-[#1E2340] transition-colors text-[#A86F00]"
                        aria-label={`Changer le symbole du joueur ${i + 1} (actuel : ${symbolIcon(symbols[i]).label})`}
                        title={`Symbole : ${symbolIcon(symbols[i]).label} — toucher pour changer`}
                      >
                        <SymIcon size={15} aria-hidden />
                      </button>
                      <input
                        value={names[i]}
                        onChange={(e) => setNames((ns) => ns.map((v, j) => (j === i ? e.target.value : v)))}
                        placeholder={`Joueur ${i + 1}`}
                        maxLength={14}
                        aria-label={`Nom du joueur ${i + 1}`}
                        className="flex-1 min-w-0 bg-white border-2 border-[#1E2340]/20 rounded-xl px-4 py-2.5 min-h-[48px] outline-none focus:border-[#1E2340]"
                      />
                      {opts.mode === 'equipe' && (
                        <span className="text-xs font-bold px-2 py-1 rounded-lg border-2 shrink-0"
                          style={{ color: i % 2 === 0 ? '#FF5A5F' : '#00B8A9', borderColor: i % 2 === 0 ? '#FF5A5F' : '#00B8A9' }}>
                          {TEAM_NAMES[i % 2]}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 mt-2 flex-wrap">
                      <span className="text-[11px] uppercase tracking-wider text-[#6B7394] mr-1">Difficulté</span>
                      {/* ⓘ informations sur le niveau choisi : ce que le niveau demande, question la plus difficile par thème (retour ami) */}
                      <button
                        onClick={() => setLevelInfo(levels[i])}
                        aria-label={`Informations sur le niveau ${LEVEL_META[levels[i]].label} : exemples de questions les plus difficiles par thème`}
                        title="Voir ce que demande ce niveau : exemples de questions par thème"
                        className="w-6 h-6 rounded-full border-2 border-[#1E2340]/30 text-[#4A5275] grid place-items-center hover:border-[#1E2340] hover:text-[#A86F00] transition-colors shrink-0"
                      >
                        <Info size={13} aria-hidden />
                      </button>
                      {(Object.keys(LEVEL_META) as Level[]).map((lv) => (
                        <button key={lv} onClick={() => setLevels((ls) => ls.map((v, j) => (j === i ? lv : v)))}
                          aria-pressed={levels[i] === lv}
                          title={`${LEVEL_META[lv].desc} · ${LEVEL_META[lv].timer}s`}
                          className={`rounded-lg border-2 px-2.5 py-1 text-xs min-h-[32px] ${levels[i] === lv ? 'border-[#1E2340] bg-[#FFD200] text-[#1E2340] font-black shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white text-[#4A5275]'}`}>
                          {LEVEL_META[lv].label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              <p className="text-xs text-[#6B7394]">
                Chaque joueur joue à SA difficulté : ses questions et son chrono suivent son propre niveau —
                idéal quand un débutant partage la table avec des experts. Touchez la pastille pour la couleur,
                le bouton à côté pour le symbole du pion (étoile, croissant, cœur, mosquée, livre…).
              </p>
            </div>
          </section>

          <section className="mb-8">
            <h2 className="text-base font-black uppercase tracking-wider text-[#1E2340] mb-3">Chrono</h2>
            <div className="flex flex-wrap gap-2">
              {([
                ['level', 'Par niveau'],
                [30, '30 s'], [45, '45 s'], [60, '60 s'], [75, '75 s'],
                [0, 'Illimité'],
              ] as [GameOptions['chrono'], string][]).map(([val, label]) => (
                <button key={String(label)} onClick={() => setOpts((o) => ({ ...o, chrono: val }))}
                  aria-pressed={opts.chrono === val}
                  className={`rounded-xl border-2 px-4 py-2.5 min-h-[44px] ${opts.chrono === val ? 'border-[#1E2340] bg-[#FFD200] text-[#1E2340] font-black shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white text-[#4A5275]'}`}>
                  {label}
                </button>
              ))}
            </div>
            <p className="text-xs text-[#6B7394] mt-2">« Par niveau » suit le niveau du joueur dont c'est le tour (Débutant et Expert 75 s · Intermédiaire et Confirmé 60 s). « Illimité » recommandé si la pression dérange.</p>
          </section>

          <section className="mb-8">
            <h2 className="text-base font-black uppercase tracking-wider text-[#1E2340] mb-3">Format de partie</h2>
            <div className="grid sm:grid-cols-2 gap-2">
              {([[2, 'Mini — récréation', '8 à 12 min — idéal pour les récréations scolaires'], [3, 'Flash — 3 parts', '10 à 15 min à 2 joueurs'], [4, 'Express — 4 parts', '15 à 25 min à 2 joueurs'], [5, 'Long — 5 parts', '20 à 30 min à 2 joueurs'], [6, 'Standard — 6 parts', '25 à 40 min à 2 joueurs']] as [2 | 3 | 4 | 5 | 6, string, string][]).map(([n, title, desc]) => (
                <button key={n} onClick={() => setOpts((o) => ({ ...o, winParts: n }))} aria-pressed={opts.winParts === n}
                  disabled={opts.mode === 'cooperatif' && n !== 6}
                  className={`text-left rounded-xl border-2 px-4 py-3 min-h-[56px] ${opts.winParts === n ? 'border-[#1E2340] bg-[#FFF3B0] shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white'} ${opts.mode === 'cooperatif' && n !== 6 ? 'opacity-40' : ''}`}>
                  <p className="font-semibold">{title}</p>
                  <p className="text-xs text-[#4A5275]">{desc}</p>
                </button>
              ))}
            </div>
            {opts.mode !== 'cooperatif' && opts.winParts === 6 && (
              <button
                onClick={() => setOpts((o) => ({ ...o, marathon: !o.marathon }))}
                aria-pressed={opts.marathon}
                className={`w-full mt-2 flex items-center justify-between rounded-xl border-2 px-4 py-3 min-h-[56px] ${opts.marathon ? 'border-[#1E2340] bg-[#FFF3B0] shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white'}`}
              >
                <span className="text-left pr-3">
                  <span className="font-semibold block">Marathon (6 à 8 joueurs)</span>
                  <span className="text-xs text-[#4A5275]">Le retour au centre exige 2 questions réussies d'affilée : les soirées s'allongent dignement</span>
                </span>
                <span className={`w-11 h-6 rounded-full relative transition-colors shrink-0 ${opts.marathon ? 'bg-[#5DBB46] border-2 border-[#1E2340]' : 'bg-[#D5D9E8] border-2 border-[#1E2340]/30'}`} aria-hidden>
                  <span className={`absolute top-0 w-5 h-5 rounded-full bg-white border-2 border-[#1E2340] transition-all ${opts.marathon ? 'left-[20px]' : 'left-0'}`} />
                </span>
              </button>
            )}
          </section>

          <section className="mb-8">
            <h2 className="text-base font-black uppercase tracking-wider text-[#1E2340] mb-3">Options</h2>
            <div className="grid gap-2">
              {([
                ['balance', 'Équilibrage doux', 'Le joueur distancé de 2 parts reçoit un Indice gratuit au début de son tour'],
                ['arSimplified', 'Arabe simplifié', 'Chaque mot arabe avec sa phonétique bien visible entre parenthèses. Jamais de traduction française (elle donnerait la réponse), sauf au niveau Débutant'],
                ['reducedMotion', 'Animations réduites', 'Pulsations supprimées — pour jouer tranquillement, sans distraction visuelle'],
                ['perf3d', 'Vue 3D allégée', 'Moins d\u2019étoiles, pas de rotation automatique : fluide sur téléphones et tablettes anciennes'],
              ] as [keyof GameOptions, string, string][]).map(([key, title, desc]) => {
                const active = opts[key] as boolean;
                return (
                  <button key={key}
                    onClick={() => setOpts((o) => ({ ...o, [key]: !o[key] }))}
                    aria-pressed={active}
                    className={`w-full flex items-center justify-between rounded-xl border-2 px-4 py-3 min-h-[56px] ${active ? 'border-[#1E2340] bg-[#FFF3B0] shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white'}`}
                  >
                    <span className="text-left pr-3">
                      <span className="font-semibold block">{title}</span>
                      <span className="text-xs text-[#4A5275]">{desc}</span>
                    </span>
                    <span className={`w-11 h-6 rounded-full relative transition-colors shrink-0 ${active ? 'bg-[#5DBB46] border-2 border-[#1E2340]' : 'bg-[#D5D9E8] border-2 border-[#1E2340]/30'}`} aria-hidden>
                      <span className={`absolute top-0 w-5 h-5 rounded-full bg-white border-2 border-[#1E2340] transition-all ${active ? 'left-[20px]' : 'left-0'}`} />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="mb-10">
            <button
              onClick={() => setSenior((s) => !s)}
              aria-pressed={senior}
              className={`w-full flex items-center justify-between rounded-xl border-2 px-4 py-3 min-h-[56px] ${senior ? 'border-[#1E2340] bg-[#FFF3B0] shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white'}`}
            >
              <span className="text-left">
                <span className="font-semibold block">Mode senior</span>
                <span className="text-xs text-[#4A5275]">Texte agrandi, temps illimité, moins de pression</span>
              </span>
              <span className={`w-11 h-6 rounded-full relative transition-colors shrink-0 ${senior ? 'bg-[#5DBB46] border-2 border-[#1E2340]' : 'bg-[#D5D9E8] border-2 border-[#1E2340]/30'}`} aria-hidden>
                <span className={`absolute top-0 w-5 h-5 rounded-full bg-white border-2 border-[#1E2340] transition-all ${senior ? 'left-[20px]' : 'left-0'}`} />
              </span>
            </button>
            {senior && (
              <div className="flex gap-2 mt-2">
                {([22, 26] as const).map((sz) => (
                  <button key={sz} onClick={() => setOpts((o) => ({ ...o, seniorSize: sz }))}
                    aria-pressed={opts.seniorSize === sz}
                    className={`flex-1 rounded-xl border-2 px-4 py-2.5 min-h-[44px] ${opts.seniorSize === sz ? 'border-[#1E2340] bg-[#FFD200] text-[#1E2340] font-black shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white text-[#4A5275]'}`}>
                    Texte {sz} px
                  </button>
                ))}
              </div>
            )}
          </section>

          <div className="flex gap-3">
            <button onClick={() => setPhase('home')}
              className="jeu-btn bg-white px-6 py-3 min-h-[48px] text-[#4A5275]">
              Retour
            </button>
            <button onClick={startGame}
              className="flex-1 jeu-btn bg-[#FFD200] text-[#1E2340] py-3 min-h-[48px] ">
              C'est parti !
            </button>
          </div>
         </div>
        </div>
        {levelInfo !== null && (
          <LevelInfoModal initialLevel={levelInfo} onClose={() => setLevelInfo(null)} />
        )}
      </main>
    );
  }

  if (phase === 'winner') {
    const w = players.find((p) => p.id === winnerId);
    const ranked = [...players].sort((a, b) =>
      partsCount(b) - partsCount(a) || b.points - a.points);
    const isCoopWin = winnerMeta.kind === 'coop-win';
    const title = winnerMeta.kind === 'equipe'
      ? `${TEAM_NAMES[winnerMeta.team ?? 0]} remporte la partie !`
      : isCoopWin ? 'Victoire collective !'
        : `${w?.name} remporte la partie !`;
    return (
      <main className="min-h-screen flex flex-col jeu jeu-bg text-[#1E2340]">
        <div className="flex-1 w-full max-w-2xl mx-auto px-4 py-14 flex flex-col items-center justify-center gap-6">
          <span className="grid place-items-center w-24 h-24 rounded-full bg-[#FFD200] border-4 border-[#1E2340] shadow-[0_6px_0_#1E2340] animate-[vs-idle_1.6s_ease-in-out_infinite]"><Trophy size={48} color="#1E2340" strokeWidth={2.4} aria-hidden /></span>
          <h1 className="jeu-logo text-4xl md:text-5xl text-center leading-tight">{title}</h1>
          <p className="text-[#1E2340] font-semibold text-center max-w-md">
            {winnerMeta.kind === 'equipe'
              ? `L'équipe a réuni ${opts.winParts} parts en commun et validé le retour au centre. « Le meilleur d'entre vous est le meilleur envers les autres » (Tirmidhi, hasan).`
              : isCoopWin
                ? 'Les six parts ont été réunies ensemble et le retour au centre validé — vous avez gagné TOUS ensemble. Le savoir partagé est le plus beau des savoirs.'
                : `${opts.winParts === 6 ? 'Les six parts ont été réunies' : `${opts.winParts} parts réunies`}${opts.marathon ? ', marathon complété (2 questions au centre)' : ''} et le retour au centre validé. Bien joué — « Le meilleur d'entre vous est le meilleur envers les autres » (Tirmidhi, hasan).`}
          </p>
          <div className="w-full jeu-card p-4">
              {winnerMeta.kind === 'equipe' && (
                <div className="grid grid-cols-2 gap-3 mb-3">
                  {[0, 1].map((t) => (
                    <div key={t} className="rounded-xl border-2 p-3 text-center"
                      style={{ borderColor: t === 0 ? '#FF5A5F' : '#00B8A9' }}>
                      <p className="font-bold" style={{ color: t === 0 ? '#FF5A5F' : '#00B8A9' }}>{TEAM_NAMES[t]}</p>
                      <p className="text-2xl font-black">{teamUnion(t)}/{opts.winParts} parts</p>
                      <p className="text-xs text-[#4A5275]">{players.filter((p) => teamOf(p.id) === t).reduce((s, p) => s + p.points, 0)} savoir cumulé</p>
                    </div>
                  ))}
                </div>
              )}
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[#4A5275] text-left font-black text-xs uppercase tracking-wider">
                    <th className="py-2">Joueur</th>{winnerMeta.kind === 'equipe' && <th>Équipe</th>}<th>Parts</th><th>Savoir</th><th>Duels</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((p) => (
                    <tr key={p.id} className="border-t border-[#1E2340]/15">
                      <td className="py-2 font-black"><span className="inline-flex items-center gap-2"><span className="w-3.5 h-3.5 rounded-full border-2 border-[#1E2340]" style={{ background: p.color }} aria-hidden />{p.name}</span></td>
                      {winnerMeta.kind === 'equipe' && <td style={{ color: teamOf(p.id) === 0 ? '#FF5A5F' : '#00B8A9' }}>{TEAM_NAMES[teamOf(p.id)]}</td>}
                      <td>{partsCount(p)}/{opts.winParts}</td>
                      <td>{p.points}</td>
                      <td>{p.duelsWon}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
          </div>
          <div className="flex gap-3">
            <button onClick={() => setPhase('setup')} className="jeu-btn bg-[#FFD200] text-[#1E2340] px-6 py-3 min-h-[48px] flex items-center gap-2">
              <RotateCcw size={16} aria-hidden /> Rejouer
            </button>
            <button onClick={() => setPhase('home')} className="jeu-btn bg-white px-6 py-3 min-h-[48px] text-[#4A5275]">
              Accueil
            </button>
          </div>
        </div>
      </main>
    );
  }

  // ─── mode professeur : projection pour la classe ─────────────
  if (phase === 'prof') {
    return <ProfScreen customQs={customQs} onBack={() => setPhase('home')} />;
  }

  // ─── éditeur de questions personnalisées ─────────────────────
  if (phase === 'editor') {
    return <EditorScreen customQs={customQs} onSave={saveCustom} onBack={() => setPhase('home')} />;
  }

  // ─── écran de jeu ──────────────────────────────────────────────────────────
  return (
    <main className="min-h-screen flex flex-col jeu jeu-bg text-[#1E2340]">
      <header className="border-b-4 border-[#1E2340] px-4 py-2 flex items-center justify-between sticky top-0 bg-[#FFF9EC] z-40">
        <h1 className="jeu-logo text-[28px] leading-none">Al-'Ilm</h1>
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline text-xs text-[#6B7394]">
            {opts.mode === 'classique' ? 'Classique' : opts.mode === 'equipe' ? 'Équipes' : 'Coopératif'}
          </span>
          <SoundToggle />
          <button
            onClick={() => {
              const next = view === '2d' ? '3d' : '2d';
              setView(next);
              // petit écran : bascule automatique en 3D allégée
              if (next === '3d' && typeof window !== 'undefined' && window.innerWidth < 768 && !opts.perf3d) {
                setOpts((o) => ({ ...o, perf3d: true }));
              }
            }}
            className="jeu-btn bg-white px-3 py-1.5 text-sm flex items-center gap-1.5 min-h-[42px]"
            aria-pressed={view === '3d'}
          >
            <Eye size={15} aria-hidden /> {view === '2d' ? 'Vue 3D' : 'Vue 2D'}
          </button>
          <button
            onClick={() => { if (confirm('Quitter la partie en cours ? Elle reste sauvegardée : « Reprendre » depuis l’accueil.')) setPhase('home'); }}
            className="jeu-btn bg-white px-3 py-1.5 text-sm text-[#C2185B] min-h-[42px]"
          >
            Quitter
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row gap-5 p-4 w-full max-w-[1700px] mx-auto">
        <section className="flex-1 min-w-0 flex flex-col gap-4">
          {/* le plateau reste à l'écran (collé en haut) : seuls les joueurs, la légende et le journal défilent */}
          <div className="relative sticky top-[62px] z-20 -mx-4 px-4 pt-2 pb-2 bg-[#A9DDF5]/95 backdrop-blur-[2px]">
            <div style={{ maxWidth: 'min(940px, calc(100vh - 100px))', margin: '0 auto' }}>
            {pick && cur && (
              <PickBanner playerName={cur.name} steps={pick.steps} count={pick.targets.length} color={cur.color}
                onPass={pick.canPass ? () => pick.resolve(PASS_ID) : undefined} />
            )}
            {view === '2d' ? (
              <Board2D players={displayPlayers} currentPlayer={current} view2d reducedMotion={opts.reducedMotion} crownId={crownId}
                targets={pick?.targets ?? null} onPick={(id) => pick?.resolve(id)} />
            ) : (
              <BoardBoundary onError={() => { setView('2d'); addLog('La 3D a rencontré un souci : la partie continue en 2D, rien n’est perdu.', '#6B7394'); }}>
                <Board3D players={displayPlayers} currentPlayer={current} perf={opts.perf3d} crownId={crownId}
                  targets={pick?.targets ?? null} onPick={(id) => pick?.resolve(id)} dice={diceAnim}
                  onContextLost={() => { setView('2d'); addLog('La 3D a manqué de mémoire : la partie continue en 2D, rien n’est perdu.', '#6B7394'); }} />
              </BoardBoundary>
            )}
            {view === '2d' && diceShow && diceAnim && cur && (
              <DiceThrow value={diceAnim.value} nonce={diceAnim.nonce} settled={diceAnim.settled} playerName={cur.name} color={cur.color} />
            )}
            </div>
          </div>
          {view === '3d' && opts.perf3d && (
            <p className="text-xs text-center text-[#6B7394]">Vue 3D allégée active (mobile) — réglable à l'accueil.</p>
          )}

        </section>

        <div className="contents lg:flex lg:flex-col lg:w-[300px] lg:shrink-0 lg:ml-auto lg:gap-4 lg:sticky lg:top-[66px] lg:self-start lg:max-h-[calc(100vh-74px)] lg:overflow-y-auto lg:overscroll-contain lg:px-2 lg:pt-2 lg:pb-3">
          <PlayersPanel
            players={displayPlayersRanked}
            categories={categories}
            categoryColors={catColors}
            currentPlayer={current}
            onRoll={rollDice}
            onFinal={finalFromHub}
            atHubReady={atHubReady}
            onUseCard={openHandCard}
            cardTitle={(id) => cardById(id).title}
            turnState={turnState}
            dice={dice}
            hasAllParts={hasAllParts}
            senior={senior}
            winParts={opts.mode === 'cooperatif' ? 6 : opts.winParts}
            mode={opts.mode}
            teamUnions={opts.mode === 'equipe' ? { 0: teamUnion(0), 1: teamUnion(1) } : null}
            collective={opts.mode === 'cooperatif' ? { parts: displayCollective } : null}
          />
        </div>
      </div>

      {/* bouton flottant du dé (mobile) */}
      {turnState === 'idle' && (
        <button
          onClick={atHubReady ? finalFromHub : rollDice}
          className="fixed bottom-4 right-4 z-40 lg:hidden jeu-btn !rounded-full bg-[#FFD200] text-[#1E2340] w-16 h-16 grid place-items-center"
          aria-label="Lancer le dé"
        >
          <Dice5 size={24} aria-hidden />
        </button>
      )}

      {/* modales */}
      {modal?.kind === 'question' && cur && (
        <QuestionModal
          key={modal.question.id + String(modal.reason)}
          question={modal.question}
          categoryName={catName(modal.category)}
          categoryColor={catColors[modal.category]}
          playerName={modal.reason === 'final' ? `${cur.name} — retour au centre` : cur.name}
          senior={senior}
          seniorSize={opts.seniorSize}
          seconds={effectiveSeconds}
          jokers={cur.jokers}
          showDeep
          arabicSimplified={opts.arSimplified}
          level={cur.level}
          onConsumeJoker={(k) => { metrics.jokersUsed++; consumeJoker(cur.id, k); }}
          onResolve={onQuestionResolve}
        />
      )}

      {modal?.kind === 'duel' && (() => {
        const attacker = players.find((p) => p.id === modal.attackerId) ?? cur;
        return (
          <DuelModal
            key={modal.key}
            attacker={{ id: attacker.id, name: attacker.name, color: attacker.color, symbol: attacker.symbol, parts: attacker.parts, title: titles.get(attacker.id) ?? null, crown: crownId === attacker.id }}
            candidates={modal.candidates.map((c) => ({ ...c, title: titles.get(c.id) ?? null, crown: crownId === c.id }))}
            categories={categories.map((c) => ({ category: c.category, name: c.name }))}
            categoryColors={catColors}
            getQuestion={(c) => duelQuestion(c, attacker.id)}
            seconds={effectiveSeconds}
            senior={senior}
            onResolve={onDuelResolve}
          />
        );
      })()}

      {modal?.kind === 'joker' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E2340]/70 backdrop-blur-[2px] jeu p-4" role="dialog" aria-modal="true">
          <div className="jeu-panel p-6 max-w-sm w-full text-center">
            <Sparkles className="mx-auto text-[#A86F00] mb-3" size={34} aria-hidden />
            <p className="text-xs uppercase tracking-widest text-[#4A5275] mb-1">Joker pioché</p>
            <h2 className="text-2xl font-black text-[#1E2340] mb-1">{modal.card.label}</h2>
            <p className="text-[#1E2340] mb-6">{modal.card.desc}</p>
            <button onClick={onJokerClose} className="w-full jeu-btn bg-[#FFD200] text-[#1E2340] py-3 min-h-[48px]">
              Ajouter à ma réserve
            </button>
          </div>
        </div>
      )}

      {modal?.kind === 'card' && (
        <CardReveal key={modal.card.id + modal.playerName + String(modal.fromHand)} card={modal.card} playerName={modal.playerName} fromHand={modal.fromHand} onApply={onCardUse} onLater={modal.card.tone === 'good' && modal.card.effect !== 'hub_anchor' ? onCardLater : undefined}
          applyLabel={modal.card.effect === 'hub_anchor' ? 'OK, elle s’active toute seule' : undefined} />
      )}

      {/* choix bloquant : case avantage, catégorie d'un fromage, question finale… */}
      {choice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E2340]/70 backdrop-blur-[2px] jeu p-4" role="dialog" aria-modal="true">
          <div className="jeu-panel p-5 max-w-md w-full animate-[jeu-pop_0.3s_ease-out]">
            <h2 className="text-xl font-black text-[#1E2340] text-center">{choice.title}</h2>
            {choice.sub && <p className="text-sm font-semibold text-[#4A5275] text-center mt-1">{choice.sub}</p>}
            <div className={`grid gap-2 mt-4 ${choice.options.length > 3 ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {choice.options.map((o) => (
                <button key={o.id} onClick={() => choice.resolve(o.id)}
                  className="jeu-btn flex items-center gap-2.5 bg-white px-2.5 py-2 min-h-[56px] text-left">
                  {o.color && CATEGORY_COLORS[o.color] ? (
                    <span className="grid place-items-center rounded-[12px] shrink-0 border-[3px] border-[#1E2340] w-11 h-11" style={{ background: CATEGORY_COLORS[o.color] }} aria-hidden>
                      <span className="block w-9 h-9" dangerouslySetInnerHTML={{ __html: mascotStandalone(o.color) }} />
                    </span>
                  ) : (
                    <span className="w-5 h-5 rounded-full shrink-0 border-[3px] border-[#1E2340]" style={{ background: o.color ?? '#B9BFD3' }} aria-hidden />
                  )}
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-black text-[#1E2340] leading-tight">{o.label}</span>
                    {o.sub && <span className="block text-xs font-semibold text-[#4A5275]">{o.sub}</span>}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {okFx && (
        <div key={okFx.key} className="fixed inset-x-0 top-24 z-[55] flex justify-center pointer-events-none">
          <span className="animate-[dice-pop_0.45s_ease-out] jeu-card px-5 py-3 text-lg font-black text-[#1E2340]"
            style={{ borderColor: okFx.color }}>
            <CheckCircle2 className="inline -mt-1 mr-2" size={22} style={{ color: okFx.color }} aria-hidden />{okFx.text}
          </span>
        </div>
      )}

      {/* fromage gagné : il vole jusqu'au camembert du joueur */}
      {fightFx && (() => {
        const th = players.find((p) => p.id === fightFx.thiefId);
        const vi = players.find((p) => p.id === fightFx.victimId);
        return (
          <StealFight key={fightFx.key} cat={fightFx.cat} catName={catName(fightFx.cat)}
            thiefName={th?.name ?? ''} victimName={vi?.name ?? ''}
            thiefColor={th?.color ?? '#FF5A5F'} victimColor={vi?.color ?? '#4C6FFF'}
            thiefParts={fightFx.thiefParts} victimParts={fightFx.victimParts}
            onDone={() => { const a = fightFx.after; setFightFx(null); a(); }} />
        );
      })()}
      {duelFx && (() => {
        const pa = players.find((p) => p.id === duelFx.aId);
        const pd = players.find((p) => p.id === duelFx.dId);
        return (
          <DuelScene key={duelFx.key} spec={duelFx.spec} cat={duelFx.cat} catName={catName(duelFx.cat)}
            aName={pa?.name ?? ''} dName={pd?.name ?? ''} aColor={pa?.color ?? '#FF5A5F'} dColor={pd?.color ?? '#00B8A9'}
            aParts={duelFx.aParts} dParts={duelFx.dParts}
            onDone={() => { const a = duelFx.after; setDuelFx(null); a(); }} />
        );
      })()}
      {wedgeFx[0] && !fightFx && !duelFx && (
        <WedgeWin key={wedgeFx[0].key} pid={wedgeFx[0].pid} cat={wedgeFx[0].cat} catName={catName(wedgeFx[0].cat)}
          playerName={wedgeFx[0].pid === -2 ? 'L’équipe' : players.find((p) => p.id === wedgeFx[0].pid)?.name ?? ''}
          onDone={onWedgeDone} />
      )}

      {modal?.kind === 'info' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E2340]/70 backdrop-blur-[2px] jeu p-4" role="dialog" aria-modal="true">
          <div className="jeu-panel p-6 max-w-md w-full text-center" style={{ borderColor: modal.color ?? '#D5D9E8' }}>
            <Sparkles className="mx-auto mb-3" size={30} style={{ color: modal.color ?? '#A86F00' }} aria-hidden />
            <h2 className="text-xl font-bold mb-2" style={{ color: modal.color ?? '#1E2340' }}>{modal.title}</h2>
            <p className="text-[#1E2340] mb-5 leading-relaxed">{modal.body}</p>
            <button onClick={onInfoOk} className="w-full jeu-btn bg-[#FFD200] text-[#1E2340] py-3 min-h-[48px]">
              Compris !
            </button>
          </div>
        </div>
      )}

      <footer className="mt-auto border-t border-[#1E2340]/15 px-4 py-3 text-center text-xs text-[#6B7394]">
        Plateau façon Trivial Pursuit · 2000 questions sur 4 niveaux + éditeur · modes Classique / Équipes / Coopératif · 3 cases duel, 3 Rejoue, 6 cases avantage · badges Sahih / Établi / Hasan / Discuté · sauvegarde automatique
      </footer>
    </main>
  );
}

// ═══ Écran Mode Professeur : projection pour la classe ═══════════════════════
function ProfScreen({ customQs, onBack }: { customQs: Question[]; onBack: () => void }) {
  const [cat, setCat] = useState<string>('coran');
  const [lvl, setLvl] = useState<Level>('intermediaire');
  const [q, setQ] = useState<Question | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (secondsLeft === null || secondsLeft <= 0 || revealed) return;
    const t = setTimeout(() => setSecondsLeft((s) => (s ?? 1) - 1), 1000);
    return () => clearTimeout(t);
  }, [secondsLeft, revealed]);

  const nextQuestion = () => {
    const picked = pickQuestion(cat, lvl, [], customQs);
    setQ(picked);
    setRevealed(false);
    setSecondsLeft(null);
  };

  const cats = bank.categories;
  return (
    <main className="min-h-screen flex flex-col jeu jeu-bg text-[#1E2340]">
      <header className="border-b-4 border-[#1E2340] px-4 py-2.5 flex items-center justify-between sticky top-0 bg-[#FFF9EC] z-40">
        <h1 className="text-xl font-black text-[#1E2340] flex items-center gap-2">
          <Presentation size={20} aria-hidden /> Mode Professeur — projection
        </h1>
        <button onClick={onBack} className="jeu-btn bg-white px-4 py-1.5 text-sm text-[#1E2340] min-h-[42px]">
          Accueil
        </button>
      </header>

      <div className="flex-1 w-full max-w-4xl mx-auto px-4 py-8 flex flex-col gap-5">
        <div className="flex flex-wrap gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-[#4A5275] mb-2">Catégorie</p>
            <div className="flex flex-wrap gap-1.5">
              {cats.map((c) => (
                <button key={c.category} onClick={() => setCat(c.category)} aria-pressed={cat === c.category}
                  className={`rounded-lg border-2 px-3 py-2 text-sm min-h-[40px] ${cat === c.category ? 'border-[#1E2340] bg-[#FFD200] text-[#1E2340] font-black shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white text-[#4A5275]'}`}>
                  {c.name}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-xs uppercase tracking-widest text-[#4A5275] mb-2">Niveau</p>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(LEVEL_META) as Level[]).map((l) => (
                <button key={l} onClick={() => setLvl(l)} aria-pressed={lvl === l}
                  className={`rounded-lg border-2 px-3 py-2 text-sm min-h-[40px] ${lvl === l ? 'border-[#1E2340] bg-[#FFD200] text-[#1E2340] font-black shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white text-[#4A5275]'}`}>
                  {LEVEL_META[l].label}
                </button>
              ))}
            </div>
          </div>
          <div className="ml-auto text-right">
            <p className="text-xs uppercase tracking-widest text-[#4A5275] mb-2">Chrono classe</p>
            <div className="flex gap-2 items-center">
              {secondsLeft !== null && (
                <span className={`font-mono text-3xl font-bold ${secondsLeft <= 10 ? 'text-[#C2185B]' : 'text-[#1E2340]'}`}>
                  {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
                </span>
              )}
              <button onClick={() => setSecondsLeft(LEVEL_META[lvl].timer)}
                className="jeu-btn bg-white px-3 py-1.5 text-sm min-h-[40px] text-[#1E2340] flex items-center gap-1.5">
                <Timer size={15} aria-hidden /> Démarrer
              </button>
              <button onClick={() => setSecondsLeft(null)}
                className="jeu-btn bg-white px-3 py-1.5 text-sm min-h-[40px] text-[#4A5275]">
                Effacer
              </button>
            </div>
          </div>
        </div>

        <div className="flex-1 jeu-panel p-6 md:p-10 flex flex-col items-center justify-center text-center gap-5">
          {!q ? (
            <p className="text-[#4A5275] text-lg">Choisissez catégorie et niveau puis lancez une question pour la projeter.</p>
          ) : (
            <>
              <span className="text-xs uppercase tracking-widest px-3 py-1 rounded-full border-2" style={{ color: CATEGORY_TEXT[q.category ?? cat] ?? CATEGORY_COLORS[q.category ?? cat], borderColor: CATEGORY_TEXT[q.category ?? cat] ?? CATEGORY_COLORS[q.category ?? cat] }}>
                {cats.find((c) => c.category === (q.category ?? cat))?.name} · {LEVEL_META[q.level].label}
                {q.id.startsWith('PERSO-') ? ' · votre question' : ''}
              </span>
              <h2 className="text-2xl md:text-4xl font-black leading-snug max-w-3xl">{q.question}</h2>
              <ul className="grid md:grid-cols-2 gap-3 w-full max-w-3xl text-left">
                {q.options.map((o, i) => (
                  <li key={i}
                    className={`rounded-[18px] border-[3px] shadow-[0_4px_0_#1E2340] px-4 py-3 text-lg md:text-xl flex items-center gap-3 ${revealed && i === q.answer ? 'border-[#1E2340] bg-[#BDEBB2] text-[#1E2340] font-black' : 'border-[#1E2340] bg-white text-[#1E2340] font-bold'}`}>
                    <span className={`w-8 h-8 shrink-0 rounded-full grid place-items-center font-bold ${revealed && i === q.answer ? 'bg-[#2F7B54] text-white' : 'bg-[#EEF1F8] text-[#4A5275]'}`}>
                      {String.fromCharCode(65 + i)}
                    </span>
                    {o}
                  </li>
                ))}
              </ul>
              {revealed && (
                <div className="w-full max-w-3xl rounded-xl border-2 border-[#3E9B6E]/50 bg-[#2F7B54]/10 p-4 text-left">
                  <p className="text-[#2F7B54] text-lg leading-relaxed">{q.explanation}</p>
                  <p className="text-xs text-[#4A5275] mt-2">Source : {q.source}</p>
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex gap-3 justify-center">
          {q && !revealed ? (
            <button onClick={() => setRevealed(true)}
              className="rounded-xl bg-[#2F7B54] text-white font-bold px-8 py-4 min-h-[56px] text-lg">
              Révéler la réponse
            </button>
          ) : null}
          <button onClick={nextQuestion}
            className="jeu-btn bg-[#FFD200] text-[#1E2340] px-8 py-4 min-h-[56px] text-lg flex items-center gap-2">
            <Plus size={18} aria-hidden /> {q ? 'Question suivante' : 'Lancer une question'}
          </button>
        </div>
        <p className="text-xs text-[#6B7394] text-center">
          Idéal en classe ou en msid : un appareil relié au projecteur, sans score ni chrono imposé.
          Vos questions personnalisées de l'éditeur participent à la pioche.
        </p>
      </div>
    </main>
  );
}

// ═══ Éditeur de questions personnalisées ═════════════════════════════════════
function EditorScreen({ customQs, onSave, onBack }: { customQs: Question[]; onSave: (qs: Question[]) => void; onBack: () => void }) {
  const [cat, setCat] = useState('coran');
  const [lvl, setLvl] = useState<Level>('debutant');
  const [text, setText] = useState('');
  const [opts4, setOpts4] = useState<string[]>(['', '', '', '']);
  const [answer, setAnswer] = useState(0);
  const [expl, setExpl] = useState('');
  const [src, setSrc] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const nOpts = 4;

  const submit = () => {
    const cleaned = opts4.slice(0, nOpts).map((o) => o.trim()).filter(Boolean);
    if (!text.trim()) { setMsg('La question est vide.'); return; }
    if (cleaned.length < 2) { setMsg('Il faut au moins 2 réponses remplies.'); return; }
    if (answer >= cleaned.length) { setMsg('La bonne réponse doit être une des options remplies.'); return; }
    const q: Question = {
      id: `PERSO-${Date.now()}`,
      category: cat,
      level: lvl,
      question: text.trim(),
      options: cleaned,
      answer: Math.min(answer, cleaned.length - 1),
      explanation: expl.trim() || 'Question ajoutée par l\u2019enseignant — explication à compléter oralement.',
      source: src.trim() || 'Question personnalisée (mode Professeur)',
      badge: 'etabli',
      terms: [],
    };
    onSave([q, ...customQs]);
    setText(''); setOpts4(['', '', '', '']); setAnswer(0); setExpl(''); setSrc('');
    setMsg(`Question ajoutée (${customQs.length + 1} en réserve) — elle entre dans la pioche du jeu et du mode Professeur.`);
  };

  const cats = bank.categories;
  return (
    <main className="min-h-screen flex flex-col jeu jeu-bg text-[#1E2340]">
      <header className="border-b-4 border-[#1E2340] px-4 py-2.5 flex items-center justify-between sticky top-0 bg-[#FFF9EC] z-40">
        <h1 className="text-xl font-black text-[#1E2340] flex items-center gap-2">
          <GraduationCap size={20} aria-hidden /> Éditeur de questions — mode Professeur
        </h1>
        <button onClick={onBack} className="jeu-btn bg-white px-4 py-1.5 text-sm text-[#1E2340] min-h-[42px]">
          Accueil
        </button>
      </header>

      <div className="flex-1 w-full max-w-2xl mx-auto px-4 py-8 flex flex-col gap-6">
        <p className="text-sm text-[#4A5275] leading-relaxed">
          Créez vos propres questions — école, madrasa, projet pédagogique.
          Elles portent le badge « Établi » de votre responsabilité pédagogique et rejoignent
          automatiquement la pioche du jeu familial et de la projection.
        </p>

        <section className="jeu-card p-5 grid gap-3">
          <div className="flex flex-wrap gap-4">
            <div>
              <p className="text-xs uppercase tracking-widest text-[#4A5275] mb-2">Catégorie</p>
              <div className="flex flex-wrap gap-1.5">
                {cats.map((c) => (
                  <button key={c.category} onClick={() => setCat(c.category)} aria-pressed={cat === c.category}
                    className={`rounded-lg border-2 px-3 py-1.5 text-sm min-h-[40px] ${cat === c.category ? 'border-[#1E2340] bg-[#FFD200] text-[#1E2340] font-black shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white text-[#4A5275]'}`}>
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs uppercase tracking-widest text-[#4A5275] mb-2">Niveau</p>
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(LEVEL_META) as Level[]).map((l) => (
                  <button key={l} onClick={() => { setLvl(l); setAnswer((a) => Math.min(a, 3)); }} aria-pressed={lvl === l}
                    className={`rounded-lg border-2 px-3 py-1.5 text-sm min-h-[40px] ${lvl === l ? 'border-[#1E2340] bg-[#FFD200] text-[#1E2340] font-black shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white text-[#4A5275]'}`}>
                    {LEVEL_META[l].label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={220}
            placeholder="Votre question (220 caractères max)"
            className="bg-white border-2 border-[#1E2340]/20 rounded-xl px-4 py-3 outline-none focus:border-[#1E2340]" />
          <div className="grid gap-2">
            {Array.from({ length: nOpts }).map((_, i) => (
              <div key={i} className="flex items-center gap-2">
                <button onClick={() => setAnswer(i)} aria-pressed={answer === i} title="Marquer comme bonne réponse"
                  className={`w-9 h-9 rounded-full grid place-items-center font-bold shrink-0 border-2 ${answer === i ? 'bg-[#2F7B54] border-[#3E9B6E] text-white' : 'bg-[#EEF1F8] border-[#1E2340]/20 text-[#4A5275]'}`}>
                  {String.fromCharCode(65 + i)}
                </button>
                <input value={opts4[i]} onChange={(e) => setOpts4((o) => o.map((v, j) => (j === i ? e.target.value : v)))}
                  maxLength={90} placeholder={`Réponse ${String.fromCharCode(65 + i)}${answer === i ? ' — bonne réponse' : ''}`}
                  className="flex-1 bg-white border-2 border-[#1E2340]/20 rounded-xl px-4 py-2.5 min-h-[44px] outline-none focus:border-[#1E2340]" />
              </div>
            ))}
            <p className="text-xs text-[#6B7394]">Touchez la lettre pour marquer la bonne réponse (4 options).</p>
          </div>
          <textarea value={expl} onChange={(e) => setExpl(e.target.value)} rows={2} maxLength={220}
            placeholder="Explication pédagogique (conseillée)"
            className="bg-white border-2 border-[#1E2340]/20 rounded-xl px-4 py-3 outline-none focus:border-[#1E2340]" />
          <input value={src} onChange={(e) => setSrc(e.target.value)} maxLength={90}
            placeholder="Source ou référence (ex. : leçon du msid, manuel scolaire)"
            className="bg-white border-2 border-[#1E2340]/20 rounded-xl px-4 py-2.5 min-h-[44px] outline-none focus:border-[#1E2340]" />
          {msg && <p className="text-sm text-[#A86F00]">{msg}</p>}
          <button onClick={submit} className="jeu-btn bg-[#FFD200] text-[#1E2340] py-3 min-h-[48px] flex items-center justify-center gap-2">
            <Plus size={17} aria-hidden /> Ajouter à ma réserve
          </button>
        </section>

        <section>
          <h2 className="text-base font-black uppercase tracking-wider text-[#1E2340] mb-3">Ma réserve ({customQs.length})</h2>
          {customQs.length === 0 ? (
            <p className="text-sm text-[#6B7394]">Aucune question personnalisée pour l'instant.</p>
          ) : (
            <ul className="grid gap-2">
              {customQs.map((q) => (
                <li key={q.id} className="rounded-xl border-2 border-[#1E2340]/25 bg-white px-4 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm text-[#1E2340]">{q.question}</p>
                    <p className="text-xs text-[#4A5275] mt-1">
                      {cats.find((c) => c.category === q.category)?.name} · {LEVEL_META[q.level].label} · bonne réponse : {q.options[q.answer]}
                    </p>
                  </div>
                  <button
                    onClick={() => onSave(customQs.filter((x) => x.id !== q.id))}
                    className="rounded-lg border-2 border-[#1E2340]/20 p-2 text-[#4A5275] hover:border-[#C86C71] hover:text-[#C2185B] shrink-0"
                    aria-label={`Supprimer la question : ${q.question.slice(0, 30)}`}
                  >
                    <Trash2 size={15} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

/** Bouton haut-parleur : coupe / remet les bruitages (mémorisé). */
function SoundToggle() {
  const muted = useMuted();
  return (
    <button onClick={() => setMuted(!muted)} className="jeu-btn bg-white px-2.5 py-1.5 min-h-[42px] min-w-[42px] flex items-center justify-center"
      aria-pressed={!muted} aria-label={muted ? 'Remettre le son' : 'Couper le son'} title={muted ? 'Remettre le son' : 'Couper le son'}>
      {muted ? <VolumeX size={18} aria-hidden /> : <Volume2 size={18} aria-hidden />}
    </button>
  );
}
