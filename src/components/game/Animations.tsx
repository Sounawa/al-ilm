'use client';

// Animations du jeu :
// - DiceThrow : dé 3D (CSS) lancé SUR le plateau, qui roule et s'arrête sur le bon chiffre ;
// - CardReveal : paquet de cartes, la carte du dessus monte et se retourne (avantage / désavantage) ;
// - WedgeWin : le fromage gagné apparaît puis vole jusqu'au camembert du joueur ;
// - StealFight : bagarre de deux bonshommes, le voleur repart avec le fromage ;
// - Camembert : le pion-camembert à 6 cases vides qui se remplissent (panneau joueurs, duel).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { sfx } from './sounds';
import { ArrowDownCircle, CheckCircle2, Gift, ShieldAlert } from 'lucide-react';
import { CATEGORY_COLORS } from './types';
import { EventCard, SECTOR_CATS, annularSector } from './board';

// ─── Camembert (6 cases, chacune orientée vers son secteur du plateau) ───────
export function Camembert({
  parts, color, size = 40, pid, label,
}: { parts: Record<string, boolean>; color: string; size?: number; pid?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="-22 -22 44 44" data-camembert={pid} aria-label={label} role="img">
      <circle r={21} fill={color} stroke="#1E2340" strokeWidth={1.4} />
      <circle r={17.5} fill="#FFFFFF" stroke="#1E2340" strokeOpacity={0.5} />
      {SECTOR_CATS.map((c, s) => {
        const d = annularSector(0, 0, 2.2, 16.6, s * 60 + 3, s * 60 + 57);
        return parts[c] ? (
          <path key={c} d={d} fill={CATEGORY_COLORS[c]} stroke="#FFFFFF" strokeWidth={0.9} strokeLinejoin="round"
            className="origin-center animate-[wedge-pop_0.6s_cubic-bezier(.2,1.6,.4,1)]" style={{ transformBox: 'fill-box' }} />
        ) : (
          <path key={c} d={d} fill="none" stroke={CATEGORY_COLORS[c]} strokeOpacity={0.55} strokeWidth={0.9} strokeDasharray="2 1.6" />
        );
      })}
    </svg>
  );
}

// ─── Dé 3D en CSS, lancé sur le plateau ──────────────────────────────────────
const PIPS: Record<number, [number, number][]> = {
  1: [[1, 1]], 2: [[0, 0], [2, 2]], 3: [[0, 0], [1, 1], [2, 2]],
  4: [[0, 0], [0, 2], [2, 0], [2, 2]], 5: [[0, 0], [0, 2], [1, 1], [2, 0], [2, 2]],
  6: [[0, 0], [0, 1], [0, 2], [2, 0], [2, 1], [2, 2]],
};
// orientation finale du cube pour montrer la face `v` face à l'écran : [rotX, rotY]
const FACE_ROT: Record<number, [number, number]> = {
  1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180],
};
const FACE_POS: Record<number, string> = {
  1: 'rotateY(0deg)', 6: 'rotateY(180deg)', 2: 'rotateY(90deg)', 5: 'rotateY(-90deg)', 3: 'rotateX(90deg)', 4: 'rotateX(-90deg)',
};

function DieCube({ value, size, spin }: { value: number; size: number; spin: boolean }) {
  const half = size / 2;
  const [rx, ry] = FACE_ROT[value];
  // même liste de fonctions au départ et à l'arrivée : le navigateur fait vraiment tourner le dé
  const final = `rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(0deg)`;
  const start = `rotateX(${rx + 900}deg) rotateY(${ry + 720}deg) rotateZ(270deg)`;
  return (
    <div style={{ width: size, height: size, perspective: 600 }}>
      <div
        className={spin ? 'animate-[die-spin_1.15s_cubic-bezier(.2,.7,.3,1)_both]' : ''}
        style={{
          width: size, height: size, position: 'relative', transformStyle: 'preserve-3d',
          transform: final, ['--final' as string]: final, ['--start' as string]: start,
        }}
      >
        {[1, 2, 3, 4, 5, 6].map((f) => (
          <div key={f} className="absolute inset-0 rounded-[18%] border-[3px] border-[#1E2340]/20"
            style={{
              background: 'radial-gradient(circle at 30% 25%, #FFFFFF, #F3EBD6)',
              transform: `${FACE_POS[f]} translateZ(${half}px)`, backfaceVisibility: 'hidden',
              boxShadow: 'inset 0 -6px 12px rgba(0,0,0,0.12)',
            }}>
            {PIPS[f].map(([gx, gy], i) => (
              <span key={i} className="absolute rounded-full"
                style={{
                  width: size * 0.17, height: size * 0.17,
                  left: size * 0.17 + gx * size * 0.24, top: size * 0.17 + gy * size * 0.24,
                  background: f === 1 ? '#E8178A' : '#1E2340',
                  boxShadow: 'inset 0 2px 2px rgba(0,0,0,0.35)',
                }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Dé lancé sur le plateau : il part du bord, rebondit en roulant et s'arrête sur `value`.
 * À poser dans un conteneur `relative` qui recouvre le plateau.
 */
export function DiceThrow({ value, nonce, settled, playerName, color }: {
  value: number; nonce: number; settled: boolean; playerName: string; color: string;
}) {
  return (
    <div key={nonce} className="absolute inset-0 z-20 pointer-events-none overflow-hidden rounded-2xl" aria-live="polite">
      <div className="absolute left-1/2 top-1/2 animate-[die-throw_1.15s_cubic-bezier(.25,.8,.35,1)_both]">
        <div className="-translate-x-1/2 -translate-y-1/2">
          <div className="absolute left-1/2 top-[70%] -translate-x-1/2 w-[86px] h-[20px] rounded-full bg-black/35 blur-md" />
          <DieCube value={value} size={78} spin />
        </div>
      </div>
      {settled && (
        <div className="absolute left-1/2 top-[63%] -translate-x-1/2 animate-[dice-pop_0.45s_ease-out] text-center">
          <span className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-lg font-black bg-[#FFF9EC] text-[#1E2340] border-[3px] border-[#1E2340] shadow-[0_4px_0_#1E2340]">
            <span className="w-4 h-4 rounded-full border-2 border-[#1E2340]" style={{ background: color }} aria-hidden />
            {playerName} · {value}
          </span>
        </div>
      )}
    </div>
  );
}

// ─── Carte avantage / désavantage ────────────────────────────────────────────
export function CardReveal({ card, playerName, onApply, onLater, fromHand, applyLabel }: {
  card: EventCard; playerName: string; onApply: () => void; onLater?: () => void; fromHand?: boolean; applyLabel?: string;
}) {
  const good = card.tone === 'good';
  const [stage, setStage] = useState<'deck' | 'flip'>('deck');
  useEffect(() => {
    const t = setTimeout(() => { setStage('flip'); sfx.card(good); }, fromHand ? 80 : 750);
    return () => clearTimeout(t);
  }, []);
  const back = good ? 'linear-gradient(135deg,#7BD35F,#3E9B2E)' : 'linear-gradient(135deg,#FF5C93,#C2126F)';
  const Icon = good ? Gift : ShieldAlert;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E2340]/70 backdrop-blur-[2px] jeu p-4" role="dialog" aria-modal="true" aria-label={`Carte ${good ? 'avantage' : 'désavantage'}`}>
      <div className="flex flex-col items-center gap-5">
        <p className="jeu-sticker text-lg md:text-xl font-black text-center">
          {fromHand ? `${playerName} sort sa carte gardée` : `${playerName} tire une carte ${good ? 'AVANTAGE' : 'DÉSAVANTAGE'}`}
        </p>
        <div className="relative w-[250px] h-[340px]" style={{ perspective: 1100 }}>
          {/* paquet */}
          {[3, 2, 1].map((k) => (
            <div key={k} className="absolute inset-0 rounded-[22px] border-[3px] border-[#1E2340]"
              style={{ background: back, transform: `translate(${k * 4}px, ${k * 4}px)`, opacity: 0.9 }} />
          ))}
          {/* carte tirée : monte puis se retourne */}
          <div className="absolute inset-0 animate-[card-draw_0.7s_cubic-bezier(.2,.9,.3,1.2)_both]">
            <div className="relative w-full h-full transition-transform duration-[650ms]"
              style={{ transformStyle: 'preserve-3d', transform: stage === 'flip' ? 'rotateY(180deg)' : 'rotateY(0deg)' }}>
              <div className="absolute inset-0 rounded-[22px] border-4 border-[#1E2340] grid place-items-center shadow-[0_8px_0_#1E2340]"
                style={{ background: back, backfaceVisibility: 'hidden' }}>
                <div className="text-center text-white">
                  <Icon size={56} className="mx-auto mb-2" aria-hidden />
                  <p className="jeu-sticker font-black text-2xl tracking-wide">{good ? 'AVANTAGE' : 'DÉSAVANTAGE'}</p>
                  <p className="text-xs opacity-80 mt-1">Al-’Ilm</p>
                </div>
              </div>
              <div className="absolute inset-0 rounded-[22px] border-4 border-[#1E2340] bg-[#FFF9EC] p-5 flex flex-col shadow-[0_8px_0_#1E2340]"
                style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}>
                <span className="self-center w-14 h-14 rounded-full grid place-items-center text-white mb-3 border-[3px] border-[#1E2340]"
                  style={{ background: back }}>
                  <Icon size={28} aria-hidden />
                </span>
                <p className="text-center text-[11px] uppercase tracking-widest font-bold" style={{ color: good ? '#2F7B1E' : '#C2126F' }}>
                  {good ? 'Carte avantage' : 'Carte désavantage'}
                </p>
                <h2 className="text-center text-2xl font-black text-[#1E2340] mt-1 mb-3">{card.title}</h2>
                <p className="text-center text-[#4A5275] leading-relaxed flex-1">{card.desc}</p>
              </div>
            </div>
          </div>
        </div>
        <div className={`flex flex-wrap justify-center gap-3 transition-opacity ${stage === 'flip' ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
          <button onClick={onApply}
            className="jeu-btn px-7 py-3 min-h-[52px] text-lg"
            style={{ background: good ? '#5DBB46' : '#E8178A', color: '#FFFFFF' }}>
            {applyLabel ?? (good ? 'Utiliser maintenant' : 'Subir le malus')}
          </button>
          {onLater && (
            <button onClick={onLater}
              className="jeu-btn bg-white text-[#1E2340] px-7 py-3 min-h-[52px] text-lg">
              {fromHand ? 'Pas maintenant' : 'Garder pour plus tard'}
            </button>
          )}
        </div>
        {onLater && !fromHand && stage === 'flip' && (
          <p className="text-xs font-bold text-white -mt-1 text-center max-w-xs">Gardée, elle apparaît sous votre nom : touchez-la à votre tour, avant de lancer le dé.</p>
        )}
      </div>
    </div>
  );
}

// ─── Fromage gagné : il apparaît puis vole jusqu'au camembert du joueur ──────
export function WedgeWin({ pid, cat, catName, playerName, onDone }: {
  pid: number; cat: string; catName: string; playerName: string; onDone: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fly, setFly] = useState<{ dx: number; dy: number } | null>(null);
  const color = CATEGORY_COLORS[cat];
  const angle = useMemo(() => SECTOR_CATS.indexOf(cat as typeof SECTOR_CATS[number]) * 60 + 30, [cat]);
  useEffect(() => { sfx.win(); }, []);
  useLayoutEffect(() => {
    const t1 = setTimeout(() => {
      const target = document.querySelector(`[data-camembert="${pid}"]`) as HTMLElement | null;
      const me = ref.current;
      if (target && me) {
        const a = me.getBoundingClientRect(); const b = target.getBoundingClientRect();
        setFly({ dx: b.left + b.width / 2 - (a.left + a.width / 2), dy: b.top + b.height / 2 - (a.top + a.height / 2) });
      } else {
        setFly({ dx: 0, dy: -400 });
      }
    }, 1100);
    const t2 = setTimeout(onDone, 1900);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [pid, onDone]);
  return (
    <div className="fixed inset-0 z-[55] pointer-events-none flex items-center justify-center">
      <div className="absolute inset-0 bg-[#1E2340]/45 animate-[fade-out_1.9s_ease-in_forwards]" />
      <div className="relative flex flex-col items-center">
        <div ref={ref}
          className="transition-transform duration-[750ms] ease-in"
          style={{ transform: fly ? `translate(${fly.dx}px, ${fly.dy}px) scale(0.18)` : 'translate(0,0) scale(1)' }}>
          <div className="animate-[wedge-arrive_0.7s_cubic-bezier(.2,1.5,.4,1)_both]">
            <svg width={150} height={150} viewBox="-40 -40 80 80" aria-hidden>
              <g transform={`rotate(${angle - 30})`}>
                <path d={annularSector(0, 0, 0, 34, -30, 30)} transform="translate(0 4)" fill="#1E2340" />
                <path d={annularSector(0, 0, 0, 34, -30, 30)} fill={color} stroke="#1E2340" strokeWidth={3} strokeLinejoin="round" />
                <path d={annularSector(0, 0, 24, 30, -24, 24)} fill="#FFFFFF" opacity={0.45} />
              </g>
            </svg>
          </div>
        </div>
        <p className={`mt-2 text-center font-black text-2xl jeu-sticker transition-opacity duration-300 ${fly ? 'opacity-0' : 'opacity-100'}`}>
          <CheckCircle2 className="inline -mt-1 mr-1" size={22} aria-hidden />
          {playerName} gagne le fromage {catName} !
        </p>
      </div>
    </div>
  );
}

/** Bandeau du choix de case : « touchez une case en surbrillance ». */
export function PickBanner({ playerName, steps, count, color, onPass }: { playerName: string; steps: number; count: number; color: string; onPass?: () => void }) {
  return (
    <div className="absolute top-2 left-1/2 -translate-x-1/2 z-10 pointer-events-none flex flex-col items-center gap-2">
      <span className="inline-flex items-center gap-2 rounded-full bg-[#FFF9EC] px-4 py-1.5 text-sm font-black text-[#1E2340] border-[3px] border-[#1E2340] shadow-[0_4px_0_#1E2340] whitespace-nowrap">
        <span className="w-3.5 h-3.5 rounded-full border-2 border-[#1E2340]" style={{ background: color }} aria-hidden />
        <ArrowDownCircle size={16} className="animate-bounce" aria-hidden />
        {playerName} · {steps} : touchez {count > 1 ? `une des ${count} cases qui brillent` : 'la case qui brille'}
      </span>
      {onPass && (
        <button onClick={onPass}
          className="pointer-events-auto jeu-btn bg-white text-[#1E2340] px-4 py-1.5 text-sm font-black min-h-[40px]">
          Ou rester ici et passer mon tour
        </button>
      )}
    </div>
  );
}

// ─── StealFight : deux petits bonshommes se bagarrent, le voleur repart avec le fromage ───
const FIGHT_MS = 3800;
const SWAP_MS = Math.round(FIGHT_MS * 0.62); // le fromage change de camembert

export type FighterEnd = 'win' | 'ko' | 'puzzled' | 'blind';
export function Fighter({ color, flip, end, face = 'sf' }: { color: string; flip?: boolean; end: FighterEnd; face?: string }) {
  // petit bonhomme-pion : corps rond à la couleur du joueur, bras et poings ;
  // visage fâché pendant la bagarre, puis content (gagnant) ou sonné (perdant)
  return (
    <g transform={flip ? 'scale(-1 1)' : undefined}>
      <ellipse cx={0} cy={40} rx={26} ry={6} fill="#1E2340" opacity={0.18} />
      <rect x={-14} y={22} width={9} height={18} rx={4} fill="#1E2340" />
      <rect x={5} y={22} width={9} height={18} rx={4} fill="#1E2340" />
      <path d="M-30 4 Q-38 -8 -30 -18" stroke="#1E2340" strokeWidth={5} fill="none" strokeLinecap="round" />
      <circle cx={-30} cy={-20} r={6} fill="#FFFFFF" stroke="#1E2340" strokeWidth={3} />
      <path d="M-28 -6 C-30 -36 30 -36 28 -6 L26 22 C14 30 -14 30 -26 22 Z" fill={color} stroke="#1E2340" strokeWidth={3.5} strokeLinejoin="round" />
      <ellipse cx={-12} cy={-16} rx={7} ry={4} fill="#FFFFFF" opacity={0.35} />
      <g className={`${face}-face1`}>
        <circle cx={-6} cy={-6} r={5.5} fill="#FFFFFF" stroke="#1E2340" strokeWidth={2} />
        <circle cx={10} cy={-6} r={5.5} fill="#FFFFFF" stroke="#1E2340" strokeWidth={2} />
        <circle cx={-4} cy={-5} r={2.6} fill="#1E2340" />
        <circle cx={12} cy={-5} r={2.6} fill="#1E2340" />
        <path d="M-12 -15 L-1 -11 M16 -15 L5 -11" stroke="#1E2340" strokeWidth={3} strokeLinecap="round" />
        <path d="M-2 8 Q3 4 8 8" stroke="#1E2340" strokeWidth={2.5} fill="none" strokeLinecap="round" />
      </g>
      <g className={`${face}-face2`}>
        {end === 'win' ? (
          <>
            <path d="M-11 -5 Q-6 -11 -1 -5 M5 -5 Q10 -11 15 -5" stroke="#1E2340" strokeWidth={3} fill="none" strokeLinecap="round" />
            <path d="M-4 4 Q3 14 10 4 Z" fill="#1E2340" />
          </>
        ) : end === 'puzzled' ? (
          <>
            <circle cx={-6} cy={-6} r={2.8} fill="#1E2340" />
            <circle cx={10} cy={-6} r={2.8} fill="#1E2340" />
            <path d="M-12 -14 L-1 -13 M5 -17 L15 -13" stroke="#1E2340" strokeWidth={2.6} strokeLinecap="round" />
            <path d="M-3 8 Q1 5 4 8 Q7 11 10 8" stroke="#1E2340" strokeWidth={2.5} fill="none" strokeLinecap="round" />
          </>
        ) : end === 'blind' ? (
          <>
            <path d="M-26 -14 L26 -12 L26 0 L-26 -2 Z" fill="#1E2340" />
            <path d="M-26 -8 L-36 -14 M-26 -6 L-36 0" stroke="#1E2340" strokeWidth={3} strokeLinecap="round" />
            <ellipse cx={3} cy={9} rx={4} ry={5} fill="#1E2340" />
          </>
        ) : (
          <>
            <path d="M-10 -10 L-2 -2 M-2 -10 L-10 -2 M6 -10 L14 -2 M14 -10 L6 -2" stroke="#1E2340" strokeWidth={2.6} strokeLinecap="round" />
            <path d="M-3 9 Q0 5 3 9 Q6 13 9 9" stroke="#1E2340" strokeWidth={2.5} fill="none" strokeLinecap="round" />
          </>
        )}
      </g>
      <path d="M26 4 Q40 0 40 -10" stroke="#1E2340" strokeWidth={5} fill="none" strokeLinecap="round" />
      <circle cx={40} cy={-12} r={6.5} fill="#FFFFFF" stroke="#1E2340" strokeWidth={3} />
    </g>
  );
}

export function MiniWedge({ color }: { color: string }) {
  // part de camembert, pointe en bas, comme celles du plateau
  return (
    <g transform="translate(0 16)">
      <path d={annularSector(0, 0, 0, 34, -30, 30)} transform="translate(0 3)" fill="#1E2340" />
      <path d={annularSector(0, 0, 0, 34, -30, 30)} fill={color} stroke="#1E2340" strokeWidth={3} strokeLinejoin="round" />
      <path d={annularSector(0, 0, 24, 30, -24, 24)} fill="#FFFFFF" opacity={0.45} />
    </g>
  );
}

export function StealFight({ thiefName, victimName, thiefColor, victimColor, cat, catName, thiefParts, victimParts, onDone }: {
  thiefName: string; victimName: string; thiefColor: string; victimColor: string;
  cat: string; catName: string;
  /** fromages de chacun AVANT le vol */
  thiefParts: Record<string, boolean>; victimParts: Record<string, boolean>;
  onDone: () => void;
}) {
  const wedge = CATEGORY_COLORS[cat] ?? '#FFD200';
  const [swapped, setSwapped] = useState(false);
  const doneRef = useRef(onDone); doneRef.current = onDone;
  useEffect(() => {
    const t0 = setTimeout(() => sfx.fight(), Math.round(FIGHT_MS * 0.15));
    const t1 = setTimeout(() => { setSwapped(true); sfx.win(); }, SWAP_MS);
    const t2 = setTimeout(() => doneRef.current(), FIGHT_MS);
    return () => { clearTimeout(t0); clearTimeout(t1); clearTimeout(t2); };
  }, []);
  const tParts = swapped ? { ...thiefParts, [cat]: true } : thiefParts;
  const vParts = swapped ? { ...victimParts, [cat]: false } : victimParts;
  const shakeDelay = Math.round(FIGHT_MS * 0.14);
  const shakeCount = Math.round((FIGHT_MS * 0.46) / 160);
  const d = `${FIGHT_MS}ms`;
  return (
    <div className="fixed inset-0 z-[56] pointer-events-none flex items-center justify-center" role="status" aria-live="polite">
      <style>{`
        .sf * { transform-box: fill-box; transform-origin: center; }
        .sf-bg { animation: sf-bg ${d} ease-out forwards; }
        @keyframes sf-bg { 0%{opacity:0} 8%{opacity:1} 88%{opacity:1} 100%{opacity:0} }
        .sf-thief { animation: sf-thief ${d} cubic-bezier(.3,.9,.4,1) forwards; }
        @keyframes sf-thief { 0%{transform:translate(-190px,0)} 14%{transform:translate(48px,0)} 60%{transform:translate(48px,0)} 64%{transform:translate(0,0)} 70%{transform:translate(0,-34px)} 76%{transform:translate(0,0)} 81%{transform:translate(0,-16px)} 86%{transform:translate(0,0)} 100%{transform:translate(0,0)} }
        .sf-victim { animation: sf-victim ${d} cubic-bezier(.3,.9,.4,1) forwards; }
        @keyframes sf-victim { 0%{transform:translate(190px,0)} 14%{transform:translate(-48px,0)} 60%{transform:translate(-48px,0)} 66%{transform:translate(6px,6px) rotate(14deg)} 100%{transform:translate(6px,6px) rotate(14deg)} }
        .sf-shake { animation: sf-shake 160ms linear infinite; }
        .sf-shake-f { animation: sf-shake 160ms linear ${shakeDelay}ms ${shakeCount}; }
        @keyframes sf-shake { 0%{transform:translate(0,0) rotate(0)} 25%{transform:translate(5px,-7px) rotate(6deg)} 50%{transform:translate(-4px,2px) rotate(-5deg)} 75%{transform:translate(3px,-4px) rotate(3deg)} 100%{transform:translate(0,0)} }
        .sf-cloud { animation: sf-cloud ${d} ease-out forwards; }
        @keyframes sf-cloud { 0%,13%{transform:scale(0);opacity:0} 19%{transform:scale(1.08);opacity:1} 40%{transform:scale(.96) rotate(8deg)} 56%{transform:scale(1.05) rotate(-6deg);opacity:1} 63%{transform:scale(1.35);opacity:0} 100%{opacity:0} }
        .sf-spin { animation: sf-spin 500ms linear infinite; }
        @keyframes sf-spin { to { transform: rotate(360deg); } }
        .sf-k1 { animation: sf-k1 ${d} ease-out forwards; }
        .sf-k2 { animation: sf-k2 ${d} ease-out forwards; }
        .sf-k3 { animation: sf-k3 ${d} ease-out forwards; }
        @keyframes sf-k1 { 0%,20%{opacity:0;transform:scale(.2)} 23%{opacity:1;transform:scale(1.25)} 32%{opacity:1;transform:scale(1)} 35%,100%{opacity:0} }
        @keyframes sf-k2 { 0%,32%{opacity:0;transform:scale(.2)} 35%{opacity:1;transform:scale(1.25)} 44%{opacity:1;transform:scale(1)} 47%,100%{opacity:0} }
        @keyframes sf-k3 { 0%,44%{opacity:0;transform:scale(.2)} 47%{opacity:1;transform:scale(1.3)} 56%{opacity:1;transform:scale(1)} 59%,100%{opacity:0} }
        .sf-wv { animation: sf-wv ${d} ease-out forwards; }
        @keyframes sf-wv { 0%,15%{opacity:1;transform:translateY(0)} 18%,100%{opacity:0;transform:translateY(10px)} }
        .sf-wt { animation: sf-wt ${d} cubic-bezier(.2,1.6,.4,1) forwards; }
        @keyframes sf-wt { 0%,62%{opacity:0;transform:translateY(20px) scale(.3)} 70%{opacity:1;transform:translateY(0) scale(1.25)} 78%,100%{opacity:1;transform:translateY(0) scale(1) rotate(0)} 84%{transform:rotate(-8deg) scale(1.05)} 92%{transform:rotate(6deg)} }
        .sf-stars { animation: sf-stars ${d} linear forwards; }
        @keyframes sf-stars { 0%,64%{opacity:0} 70%,100%{opacity:1} }
        .sf-face1 { animation: sf-f1 ${d} steps(1) forwards; }
        .sf-face2 { animation: sf-f2 ${d} steps(1) forwards; }
        @keyframes sf-f1 { 0%{opacity:1} 62%,100%{opacity:0} }
        @keyframes sf-f2 { 0%{opacity:0} 62%,100%{opacity:1} }
        .sf-cap { animation: sf-cap ${d} ease-out forwards; }
        @keyframes sf-cap { 0%,62%{opacity:0;transform:translateY(10px)} 70%,100%{opacity:1;transform:translateY(0)} }
        @media (prefers-reduced-motion: reduce) { .sf *, .sf-cap { animation-duration: 1ms !important; } }
      `}</style>
      <div className="absolute inset-0 bg-[#1E2340]/50 sf-bg" />
      <div className="relative flex flex-col items-center">
        <svg className="sf" width={380} height={250} viewBox="0 0 380 250" style={{ width: 'min(600px, 94vw)', height: 'auto', overflow: 'visible' }} aria-hidden>
          {/* le voleur (à gauche) */}
          <g transform="translate(110 170)">
            <g className="sf-thief">
              <g className="sf-shake-f">
                <Fighter color={thiefColor} end="win" />
              </g>
              <g transform="translate(0 -70)"><g className="sf-wt"><MiniWedge color={wedge} /></g></g>
            </g>
          </g>
          {/* celui qui avait le fromage (à droite) */}
          <g transform="translate(270 170)">
            <g className="sf-victim">
              <g className="sf-shake-f" style={{ animationDelay: `${shakeDelay + 80}ms` }}>
                <Fighter color={victimColor} flip end="ko" />
              </g>
              <g transform="translate(0 -70)"><g className="sf-wv"><MiniWedge color={wedge} /></g></g>
              <g transform="translate(0 -52)" className="sf-stars">
                <g className="sf-spin">
                  {[0, 120, 240].map((a) => (
                    <text key={a} x={Math.round(Math.cos((a * Math.PI) / 180) * 22)} y={Math.round(Math.sin((a * Math.PI) / 180) * 8)} fontSize={16} textAnchor="middle" fill="#FFD200" stroke="#1E2340" strokeWidth={1}>★</text>
                  ))}
                </g>
              </g>
            </g>
          </g>
          {/* le nuage de bagarre */}
          <g transform="translate(190 150)">
            <g className="sf-cloud">
              <g className="sf-spin" style={{ animationDuration: '900ms' }}>
                {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
                  <circle key={a} cx={Math.round(Math.cos((a * Math.PI) / 180) * 52)} cy={Math.round(Math.sin((a * Math.PI) / 180) * 38)} r={30} fill="#FFFFFF" stroke="#1E2340" strokeWidth={3} />
                ))}
                <ellipse cx={0} cy={0} rx={62} ry={46} fill="#FFFFFF" />
              </g>
              {/* bras, jambes et poings qui dépassent */}
              <g className="sf-shake">
                <circle cx={-70} cy={-40} r={8} fill={thiefColor} stroke="#1E2340" strokeWidth={3} />
                <circle cx={72} cy={30} r={8} fill={victimColor} stroke="#1E2340" strokeWidth={3} />
                <circle cx={10} cy={-62} r={7} fill="#FFFFFF" stroke="#1E2340" strokeWidth={3} />
                <rect x={-30} y={40} width={9} height={22} rx={4} fill="#1E2340" transform="rotate(-25 -26 50)" />
                <rect x={28} y={38} width={9} height={22} rx={4} fill="#1E2340" transform="rotate(30 32 48)" />
                <text x={-18} y={6} fontSize={22}>💢</text>
                <text x={8} y={-10} fontSize={18}>⭐</text>
              </g>
            </g>
          </g>
          {/* onomatopées */}
          <g transform="translate(110 70)"><g className="sf-k1"><text textAnchor="middle" fontSize={34} fontWeight={900} fill="#FFD200" stroke="#1E2340" strokeWidth={2.5} paintOrder="stroke">PAF !</text></g></g>
          <g transform="translate(280 80)"><g className="sf-k2"><text textAnchor="middle" fontSize={34} fontWeight={900} fill="#FF5A5F" stroke="#1E2340" strokeWidth={2.5} paintOrder="stroke">BIM !</text></g></g>
          <g transform="translate(190 52)"><g className="sf-k3"><text textAnchor="middle" fontSize={38} fontWeight={900} fill="#00B8A9" stroke="#1E2340" strokeWidth={2.5} paintOrder="stroke">POW !</text></g></g>
        </svg>
        {/* les camemberts des deux joueurs : le fromage passe de l'un à l'autre */}
        <div className="flex gap-10 sm:gap-24 -mt-2">
          {[
            { name: thiefName, color: thiefColor, parts: tParts, win: true },
            { name: victimName, color: victimColor, parts: vParts, win: false },
          ].map((x) => (
            <div key={x.name + x.win} className="flex flex-col items-center gap-1 rounded-2xl bg-white/90 border-2 border-[#1E2340] px-3 py-2 shadow-[0_3px_0_#1E2340] transition-transform duration-300"
              style={{ transform: swapped && x.win ? 'scale(1.12)' : 'scale(1)' }}>
              <Camembert parts={x.parts} color={x.color} size={92} label={`Fromages de ${x.name}`} />
              <span className="font-black text-sm text-[#1E2340] max-w-[120px] truncate">{x.name}</span>
              <span className={`text-xs font-bold ${swapped ? (x.win ? 'text-[#2E8B57]' : 'text-[#D81B60]') : 'text-transparent'}`}>
                {x.win ? `+1 ${catName}` : `−1 ${catName}`}
              </span>
            </div>
          ))}
        </div>
        <p className="sf-cap mt-3 px-4 text-center font-black text-2xl jeu-sticker max-w-[92vw]">
          {thiefName} récupère le fromage {catName} de {victimName} !
        </p>
      </div>
    </div>
  );
}
