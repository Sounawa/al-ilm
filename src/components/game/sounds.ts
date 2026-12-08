'use client';
/**
 * Bruitages du jeu, synthétisés en direct (Web Audio) : aucun fichier, marche hors ligne.
 * Une seule « palette » : sons ronds de bois et de clochettes, comme un jeu de société.
 * Coupés par le bouton haut-parleur (mémorisé dans localStorage).
 */
import { useSyncExternalStore } from 'react';

const KEY = 'alilm-sound-muted';
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
const listeners = new Set<() => void>();

if (typeof window !== 'undefined') {
  try { muted = localStorage.getItem(KEY) === '1'; } catch { /* stockage indisponible */ }
  // le navigateur n'autorise le son qu'après un geste : on débloque au premier toucher
  const unlock = () => { audio(); };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Une note : forme d'onde, fréquence (avec glissé optionnel), attaque courte, extinction douce. */
function tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; delay?: number; to?: number } = {}) {
  const ac = audio();
  if (!ac || !master || muted) return;
  const t0 = ac.currentTime + (opts.delay ?? 0);
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = opts.type ?? 'triangle';
  osc.frequency.setValueAtTime(freq, t0);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
  const v = opts.vol ?? 0.3;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(v, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

/** Souffle filtré (dé qui roule, carte qui se retourne, impact). */
function noise(dur: number, opts: { freq?: number; q?: number; vol?: number; delay?: number; to?: number } = {}) {
  const ac = audio();
  if (!ac || !master || muted) return;
  const t0 = ac.currentTime + (opts.delay ?? 0);
  const len = Math.max(1, Math.floor(ac.sampleRate * dur));
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(opts.freq ?? 1200, t0);
  if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t0 + dur);
  f.Q.value = opts.q ?? 1.2;
  const g = ac.createGain();
  const v = opts.vol ?? 0.3;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(v, t0 + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
}

// gamme de do majeur (Hz) : tous les sons « positifs » piochent dedans, ils vont ensemble
const C5 = 523.25, D5 = 587.33, E5 = 659.25, G5 = 783.99, A5 = 880, C6 = 1046.5, E6 = 1318.5, G6 = 1568;

let tickAlt = false;

/** Compteur pour les tests (dev) : combien de fois chaque son a été demandé. */
export const sfxCount: Record<string, number> = {};
const count = (k: string) => { sfxCount[k] = (sfxCount[k] ?? 0) + 1; };

export const sfx = {
  /** « tic » de bois, à chaque case franchie (deux hauteurs qui alternent : tic-tac). */
  tick() {
    count('tick');
    tickAlt = !tickAlt;
    tone(tickAlt ? 1900 : 1600, 0.05, { type: 'square', vol: 0.11 });
    noise(0.03, { freq: 3200, q: 4, vol: 0.12 });
  },
  /** « bip » du compte à rebours (10 → 1) ; plus aigu sur les 3 dernières secondes. */
  beep(urgent = false) {
    count('beep');
    tone(urgent ? 1320 : 880, urgent ? 0.14 : 0.1, { type: 'sine', vol: urgent ? 0.32 : 0.24 });
  },
  /** Temps écoulé : petit buzzer qui descend. */
  timeUp() {
    count('timeUp');
    tone(330, 0.45, { type: 'sawtooth', vol: 0.16, to: 160 });
  },
  /** Bonne réponse : deux notes qui montent. */
  right() {
    count('right');
    tone(E5, 0.14, { vol: 0.28 });
    tone(A5, 0.26, { vol: 0.28, delay: 0.1 });
  },
  /** Mauvaise réponse : deux notes graves qui descendent. */
  wrong() {
    count('wrong');
    tone(311, 0.18, { type: 'square', vol: 0.12 });
    tone(233, 0.32, { type: 'square', vol: 0.12, delay: 0.16 });
  },
  /** Fromage gagné : arpège joyeux + scintillement, calé sur l'animation qui vole au camembert. */
  /** Bagarre pour un fromage : coups étouffés « paf / bim / pow ». */
  fight() {
    count('fight');
    [0, 0.17, 0.31, 0.5, 0.62, 0.8].forEach((d, i) => {
      noise(0.09, { freq: 500 + (i % 3) * 350, q: 1.5, vol: 0.32, delay: d });
      tone(170 - (i % 2) * 40, 0.08, { type: 'square', vol: 0.1, delay: d, to: 70 });
    });
  },
  win() {
    count('win');
    [C5, E5, G5, C6].forEach((f, i) => tone(f, 0.22, { vol: 0.26, delay: i * 0.085 }));
    [E6, G6, E6, G6].forEach((f, i) => tone(f, 0.12, { type: 'sine', vol: 0.12, delay: 0.38 + i * 0.07 }));
    tone(C6, 0.6, { type: 'sine', vol: 0.18, delay: 0.38 });
  },
  /** Petit « ding » quand c'est juste sans nouveau fromage. */
  ok() {
    count('ok');
    tone(G5, 0.12, { type: 'sine', vol: 0.22 });
    tone(C6, 0.3, { type: 'sine', vol: 0.22, delay: 0.08 });
  },
  /** Fromage perdu (duel). */
  lose() {
    count('lose');
    tone(G5 / 2, 0.2, { vol: 0.2 });
    tone(E5 / 2, 0.2, { vol: 0.2, delay: 0.15 });
    tone(C5 / 2, 0.45, { vol: 0.2, delay: 0.3 });
  },
  /** Dé qui roule sur la table (petits chocs) puis s'arrête. */
  dice(ms = 1250) {
    count('dice');
    const n = Math.max(3, Math.round(ms / 110));
    for (let i = 0; i < n; i++) {
      const t = (i / n) ** 1.3 * (ms / 1000);
      noise(0.04, { freq: 900 + Math.random() * 900, q: 3, vol: 0.2 * (1 - i / (n + 2)), delay: t });
    }
  },
  /** Le dé se pose : toc. */
  diceLand() {
    count('diceLand');
    tone(220, 0.12, { type: 'sine', vol: 0.3, to: 110 });
    noise(0.05, { freq: 700, q: 2, vol: 0.2 });
  },
  /** Carte qui se retourne (souffle) puis jingle avantage ou désavantage. */
  card(good: boolean) {
    count('card');
    noise(0.22, { freq: 600, to: 3000, q: 0.8, vol: 0.18 });
    if (good) [C5, E5, G5].forEach((f, i) => tone(f, 0.2, { type: 'sine', vol: 0.22, delay: 0.2 + i * 0.07 }));
    else { tone(D5 / 2, 0.22, { type: 'square', vol: 0.11, delay: 0.2 }); tone(C5 / 2.2, 0.36, { type: 'square', vol: 0.11, delay: 0.36 }); }
  },
  /** VERSUS : souffle qui monte, puis gros impact au « VS ». */
  versus() {
    count('versus');
    noise(0.5, { freq: 300, to: 2500, q: 0.7, vol: 0.2 });
    tone(140, 0.6, { type: 'sine', vol: 0.5, to: 45, delay: 0.5 });
    noise(0.35, { freq: 180, q: 0.6, vol: 0.4, delay: 0.5 });
    tone(A5, 0.25, { type: 'square', vol: 0.08, delay: 0.52 });
  },
  /** Victoire finale : petite fanfare. */
  victory() {
    count('victory');
    const seq: [number, number, number][] = [[C5, 0, 0.16], [C5, 0.16, 0.1], [C5, 0.27, 0.1], [G5, 0.38, 0.3], [E5, 0.7, 0.16], [G5, 0.86, 0.16], [C6, 1.02, 0.7]];
    seq.forEach(([f, d, l]) => { tone(f, l, { vol: 0.26, delay: d }); tone(f / 2, l, { type: 'sine', vol: 0.16, delay: d }); });
  },
  /** Clic de bouton discret. */
  pop() {
    count('pop');
    tone(1200, 0.06, { type: 'sine', vol: 0.14, to: 700 });
  },
};

export function isMuted() { return muted; }
export function setMuted(m: boolean) {
  muted = m;
  try { localStorage.setItem(KEY, m ? '1' : '0'); } catch { /* ignore */ }
  listeners.forEach((l) => l());
  if (!m) sfx.ok();
}
/** Pour le bouton haut-parleur : se met à jour quand on coupe / remet le son. */
export function useMuted() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => muted,
    () => false,
  );
}
