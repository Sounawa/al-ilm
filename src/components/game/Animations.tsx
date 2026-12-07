'use client';

// Animations du jeu :
// - DiceThrow : dé 3D (CSS) lancé SUR le plateau, qui roule et s'arrête sur le bon chiffre ;
// - CardReveal : paquet de cartes, la carte du dessus monte et se retourne (avantage / désavantage) ;
// - WedgeWin : le fromage gagné apparaît puis vole jusqu'au camembert du joueur ;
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
export function CardReveal({ card, playerName, onApply, onLater, fromHand }: {
  card: EventCard; playerName: string; onApply: () => void; onLater?: () => void; fromHand?: boolean;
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
            {good ? 'Utiliser maintenant' : 'Subir le malus'}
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
export function PickBanner({ playerName, steps, count, color }: { playerName: string; steps: number; count: number; color: string }) {
  return (
    <div className="absolute top-2 left-1/2 -translate-x-1/2 z-10 pointer-events-none">
      <span className="inline-flex items-center gap-2 rounded-full bg-[#FFF9EC] px-4 py-1.5 text-sm font-black text-[#1E2340] border-[3px] border-[#1E2340] shadow-[0_4px_0_#1E2340] whitespace-nowrap">
        <span className="w-3.5 h-3.5 rounded-full border-2 border-[#1E2340]" style={{ background: color }} aria-hidden />
        <ArrowDownCircle size={16} className="animate-bounce" aria-hidden />
        {playerName} · {steps} : touchez une des {count} cases qui brillent
      </span>
    </div>
  );
}
