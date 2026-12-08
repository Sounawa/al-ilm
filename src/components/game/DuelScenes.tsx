'use client';

// Les 16 issues d'un duel, chacune avec sa petite scène animée (3,8 s) :
// trésor, trou-piège, aveuglé, coup de vent, choc des champions, fromage qui se dédouble…
// Les 2 cas où un joueur prend le fromage de l'autre réutilisent la bagarre (StealFight).
// À gauche l'attaquant, à droite le défenseur ; sous chacun, son camembert avant → après.
import { useEffect, useRef, useState } from 'react';
import { sfx } from './sounds';
import { CATEGORY_COLORS } from './types';
import { Camembert, Fighter, FighterEnd, MiniWedge, StealFight } from './Animations';

export const SCENE_MS = 3800;
const SWAP_MS = Math.round(SCENE_MS * 0.62);

type Action = 'cheer' | 'fall' | 'blind' | 'shrug' | 'bump';
type WedgeAnim = 'none' | 'keep' | 'gain' | 'lose-fall' | 'lose-fly';
type Prop = 'chest-open' | 'chest-locked' | 'clone-to-a' | 'clone-to-d' | 'clash' | 'wind' | 'none';

export type DuelSceneSpec = {
  /** numéro du cas (ex. « 2b ») et situation, pour l'aperçu */
  id: string;
  aHas: boolean; dHas: boolean; aOk: boolean; dOk: boolean;
  steal?: 'a' | 'd'; // qui prend le fromage de l'autre (bagarre)
  a?: Action; d?: Action; aW?: WedgeAnim; dW?: WedgeAnim; prop?: Prop;
  caption: (a: string, d: string, cat: string) => string;
};

const S = (x: DuelSceneSpec) => x;

/** Une scène par combinaison : qui a le fromage × qui répond juste. */
export const DUEL_SCENES: DuelSceneSpec[] = [
  // 1. personne n'a le fromage
  S({ id: '1a', aHas: false, dHas: false, aOk: true, dOk: true, a: 'cheer', d: 'cheer', aW: 'gain', dW: 'gain', prop: 'chest-open',
    caption: (a, d, c) => `Trésor ! ${a} et ${d} gagnent chacun le fromage ${c}.` }),
  S({ id: '1b', aHas: false, dHas: false, aOk: true, dOk: false, a: 'cheer', d: 'fall', aW: 'gain', prop: 'chest-open',
    caption: (a, d, c) => `${a} ouvre le trésor : fromage ${c} ! ${d} tombe dans un trou.` }),
  S({ id: '1c', aHas: false, dHas: false, aOk: false, dOk: true, a: 'fall', d: 'cheer', dW: 'gain', prop: 'chest-open',
    caption: (a, d, c) => `${d} ouvre le trésor : fromage ${c} ! ${a} tombe dans un trou.` }),
  S({ id: '1d', aHas: false, dHas: false, aOk: false, dOk: false, a: 'shrug', d: 'shrug', prop: 'chest-locked',
    caption: (_a, _d, c) => `Le coffre reste fermé : personne ne gagne le fromage ${c}.` }),
  // 2. seul l'attaquant l'a
  S({ id: '2a', aHas: true, dHas: false, aOk: true, dOk: true, a: 'cheer', d: 'cheer', aW: 'keep', dW: 'gain', prop: 'clone-to-d',
    caption: (a, d, c) => `Le fromage ${c} se dédouble : ${a} le garde, ${d} l'a aussi !` }),
  S({ id: '2b', aHas: true, dHas: false, aOk: true, dOk: false, a: 'cheer', d: 'fall', aW: 'keep',
    caption: (a, d, c) => `${d} voulait le fromage ${c} de ${a}… et tombe dans un piège !` }),
  S({ id: '2c', aHas: true, dHas: false, aOk: false, dOk: true, steal: 'd',
    caption: (a, d, c) => `${d} récupère le fromage ${c} de ${a} !` }),
  S({ id: '2d', aHas: true, dHas: false, aOk: false, dOk: false, a: 'shrug', d: 'blind', aW: 'lose-fly', prop: 'wind',
    caption: (a, d, c) => `Coup de vent ! Le fromage ${c} de ${a} s'envole, ${d} n'y voit rien.` }),
  // 3. seul le défenseur l'a
  S({ id: '3a', aHas: false, dHas: true, aOk: true, dOk: true, a: 'cheer', d: 'cheer', aW: 'gain', dW: 'keep', prop: 'clone-to-a',
    caption: (a, d, c) => `Le fromage ${c} se dédouble : ${d} le garde, ${a} l'a aussi !` }),
  S({ id: '3b', aHas: false, dHas: true, aOk: true, dOk: false, steal: 'a',
    caption: (a, d, c) => `${a} récupère le fromage ${c} de ${d} !` }),
  S({ id: '3c', aHas: false, dHas: true, aOk: false, dOk: true, a: 'blind', d: 'cheer', dW: 'keep',
    caption: (a, d, c) => `${a} cherche le fromage ${c} à tâtons… raté, ${d} le garde.` }),
  S({ id: '3d', aHas: false, dHas: true, aOk: false, dOk: false, a: 'blind', d: 'fall', dW: 'lose-fall',
    caption: (a, d, c) => `${d} tombe dans un trou et y perd son fromage ${c}. ${a} n'a rien vu !` }),
  // 4. les deux l'ont
  S({ id: '4a', aHas: true, dHas: true, aOk: true, dOk: true, a: 'bump', d: 'bump', aW: 'keep', dW: 'keep', prop: 'clash',
    caption: (a, d, c) => `Choc des champions : ${a} et ${d} gardent leur fromage ${c}.` }),
  S({ id: '4b', aHas: true, dHas: true, aOk: true, dOk: false, a: 'cheer', d: 'fall', aW: 'keep', dW: 'lose-fall',
    caption: (_a, d, c) => `${d} tombe dans un trou avec son fromage ${c} : perdu !` }),
  S({ id: '4c', aHas: true, dHas: true, aOk: false, dOk: true, a: 'fall', d: 'cheer', aW: 'lose-fall', dW: 'keep',
    caption: (a, _d, c) => `${a} tombe dans un trou avec son fromage ${c} : perdu !` }),
  S({ id: '4d', aHas: true, dHas: true, aOk: false, dOk: false, a: 'shrug', d: 'shrug', aW: 'lose-fly', dW: 'lose-fly', prop: 'wind',
    caption: (_a, _d, c) => `Tempête ! Les deux fromages ${c} s'envolent.` }),
];

/** La scène qui correspond au résultat d'un duel. */
export function duelScene(aHas: boolean, dHas: boolean, aOk: boolean, dOk: boolean): DuelSceneSpec {
  return DUEL_SCENES.find((x) => x.aHas === aHas && x.dHas === dHas && x.aOk === aOk && x.dOk === dOk)!;
}

const END_FACE: Record<Action, FighterEnd> = { cheer: 'win', fall: 'ko', blind: 'blind', shrug: 'puzzled', bump: 'win' };

const CSS = (d: string) => `
  .ds * { transform-box: fill-box; transform-origin: center; }
  .ds-bg { animation: ds-bg ${d} ease-out forwards; }
  @keyframes ds-bg { 0%{opacity:0} 8%{opacity:1} 88%{opacity:1} 100%{opacity:0} }
  .ds-face1 { animation: ds-f1 ${d} steps(1) forwards; }
  .ds-face2 { animation: ds-f2 ${d} steps(1) forwards; }
  @keyframes ds-f1 { 0%{opacity:1} 62%,100%{opacity:0} }
  @keyframes ds-f2 { 0%{opacity:0} 62%,100%{opacity:1} }
  .dsb-face1 { animation: dsb-f1 ${d} steps(1) forwards; }
  .dsb-face2 { animation: dsb-f2 ${d} steps(1) forwards; }
  @keyframes dsb-f1 { 0%{opacity:1} 22%,100%{opacity:0} }
  @keyframes dsb-f2 { 0%{opacity:0} 22%,100%{opacity:1} }

  /* déplacements : --dir = 1 pour l'attaquant (à gauche), -1 pour le défenseur */
  .ds-cheer { animation: ds-cheer ${d} cubic-bezier(.3,.9,.4,1) forwards; }
  @keyframes ds-cheer {
    0%{transform:translate(calc(var(--dir) * -190px),0)} 14%{transform:translate(0,0)} 60%{transform:translate(0,0)}
    66%{transform:translate(0,-34px)} 72%{transform:translate(0,0)} 78%{transform:translate(0,-16px)} 84%,100%{transform:translate(0,0)} }
  .ds-shrug { animation: ds-shrug ${d} cubic-bezier(.3,.9,.4,1) forwards; }
  @keyframes ds-shrug {
    0%{transform:translate(calc(var(--dir) * -190px),0)} 14%{transform:translate(0,0)}
    30%{transform:translate(calc(var(--dir) * 18px),0)} 40%{transform:translate(calc(var(--dir) * 18px),0) rotate(-7deg)}
    50%{transform:translate(calc(var(--dir) * 18px),0) rotate(7deg)} 58%,100%{transform:translate(calc(var(--dir) * 10px),0) rotate(0)} }
  .ds-bump { animation: ds-bump ${d} cubic-bezier(.3,.9,.4,1) forwards; }
  @keyframes ds-bump {
    0%{transform:translate(calc(var(--dir) * -190px),0)} 14%{transform:translate(0,0)}
    26%{transform:translate(calc(var(--dir) * 34px),0)} 30%{transform:translate(calc(var(--dir) * -6px),0)}
    40%{transform:translate(calc(var(--dir) * 34px),0)} 44%{transform:translate(calc(var(--dir) * -10px),0)}
    60%{transform:translate(0,0)} 66%{transform:translate(0,-26px)} 74%,100%{transform:translate(0,0)} }
  .ds-fall { animation: ds-fall ${d} cubic-bezier(.3,.9,.4,1) forwards; }
  @keyframes ds-fall {
    0%{transform:translate(calc(var(--dir) * -190px),0)} 14%{transform:translate(0,0)}
    24%{transform:translate(calc(var(--dir) * 26px),0)} 30%{transform:translate(calc(var(--dir) * 30px),-16px)}
    34%{transform:translate(calc(var(--dir) * 30px),0)} 44%,64%{transform:translate(calc(var(--dir) * 30px),125px)}
    72%{transform:translate(calc(var(--dir) * 30px),-10px)} 78%,100%{transform:translate(calc(var(--dir) * 30px),0) rotate(calc(var(--dir) * -10deg))} }
  .ds-blind { animation: ds-blind ${d} ease-in-out forwards; }
  @keyframes ds-blind {
    0%{transform:translate(calc(var(--dir) * -190px),0)} 14%{transform:translate(0,0)}
    24%{transform:translate(calc(var(--dir) * 12px),0) rotate(calc(var(--dir) * -8deg))}
    33%{transform:translate(calc(var(--dir) * -24px),0) rotate(calc(var(--dir) * 8deg))}
    42%{transform:translate(calc(var(--dir) * 8px),0) rotate(calc(var(--dir) * -6deg))}
    51%{transform:translate(calc(var(--dir) * -34px),0) rotate(calc(var(--dir) * 9deg))}
    60%,100%{transform:translate(calc(var(--dir) * -20px),0) rotate(0)} }

  /* fromages au-dessus des têtes */
  .ds-w-keep { animation: ds-w-keep ${d} cubic-bezier(.2,1.6,.4,1) forwards; }
  @keyframes ds-w-keep { 0%,62%{transform:scale(1)} 70%{transform:scale(1.25)} 78%,100%{transform:scale(1)} }
  .ds-w-gain { animation: ds-w-gain ${d} cubic-bezier(.2,1.6,.4,1) forwards; }
  @keyframes ds-w-gain { 0%,60%{opacity:0;transform:translateY(20px) scale(.3)} 68%{opacity:1;transform:translateY(0) scale(1.25)} 76%,100%{opacity:1;transform:scale(1)} }
  .ds-w-lose-fall { animation: ds-w-lose-fall ${d} steps(1) forwards; }
  @keyframes ds-w-lose-fall { 0%{opacity:1} 50%,100%{opacity:0} }
  .ds-w-lose-fly { animation: ds-w-lose-fly ${d} ease-in forwards; }
  @keyframes ds-w-lose-fly { 0%,34%{opacity:1;transform:translate(0,0) rotate(0)} 44%{transform:translate(calc(var(--dir) * -30px),-40px) rotate(60deg)}
    58%{opacity:1;transform:translate(calc(var(--dir) * -110px),-150px) rotate(300deg) scale(.7)} 62%,100%{opacity:0;transform:translate(calc(var(--dir) * -130px),-190px) scale(.4)} }

  .ds-hole { animation: ds-hole ${d} ease-out forwards; }
  @keyframes ds-hole { 0%,20%{transform:scale(0)} 26%,84%{transform:scale(1)} 92%,100%{transform:scale(0)} }
  .ds-stars { animation: ds-stars ${d} linear forwards; }
  @keyframes ds-stars { 0%,72%{opacity:0} 78%,100%{opacity:1} }
  .ds-q { animation: ds-q ${d} ease-out forwards; }
  @keyframes ds-q { 0%,28%{opacity:0;transform:scale(.3)} 34%{opacity:1;transform:scale(1.3)} 40%,100%{opacity:1;transform:scale(1)} }
  .ds-spin { animation: ds-spin 600ms linear infinite; }
  @keyframes ds-spin { to { transform: rotate(360deg); } }

  /* coffre */
  .ds-chest { animation: ds-chest ${d} cubic-bezier(.2,1.5,.4,1) forwards; }
  @keyframes ds-chest { 0%,8%{opacity:0;transform:translateY(-120px)} 18%{opacity:1;transform:translateY(0)} 22%{transform:scale(1.1,.9)} 26%,82%{opacity:1;transform:scale(1)} 92%,100%{opacity:0} }
  .ds-lid-open { animation: ds-lid ${d} cubic-bezier(.2,1.5,.4,1) forwards; transform-origin: 0% 100% !important; }
  @keyframes ds-lid { 0%,40%{transform:rotate(0)} 48%,100%{transform:rotate(-55deg)} }
  .ds-shake { animation: ds-shake ${d} linear forwards; }
  @keyframes ds-shake { 0%,30%{transform:rotate(0)} 33%{transform:rotate(-6deg)} 36%{transform:rotate(6deg)} 39%{transform:rotate(-6deg)} 42%{transform:rotate(6deg)} 45%,100%{transform:rotate(0)} }
  .ds-lock { animation: ds-lock ${d} cubic-bezier(.2,1.6,.4,1) forwards; }
  @keyframes ds-lock { 0%,44%{opacity:0;transform:scale(.2)} 50%{opacity:1;transform:scale(1.3)} 56%,82%{opacity:1;transform:scale(1)} 90%,100%{opacity:0} }
  .ds-glow { animation: ds-glow ${d} ease-out forwards; }
  @keyframes ds-glow { 0%,42%{opacity:0;transform:scale(.3)} 50%{opacity:1;transform:scale(1.2)} 62%{opacity:.8;transform:scale(1)} 76%,100%{opacity:0} }
  .ds-rise-a { animation: ds-rise-a ${d} cubic-bezier(.3,.8,.4,1) forwards; }
  .ds-rise-d { animation: ds-rise-d ${d} cubic-bezier(.3,.8,.4,1) forwards; }
  @keyframes ds-rise-a { 0%,44%{opacity:0;transform:translate(0,0) scale(.4)} 50%{opacity:1;transform:translate(0,-60px) scale(.9)} 60%{opacity:1;transform:translate(-80px,-90px) scale(1)} 63%,100%{opacity:0;transform:translate(-80px,-90px)} }
  @keyframes ds-rise-d { 0%,44%{opacity:0;transform:translate(0,0) scale(.4)} 50%{opacity:1;transform:translate(0,-60px) scale(.9)} 60%{opacity:1;transform:translate(80px,-90px) scale(1)} 63%,100%{opacity:0;transform:translate(80px,-90px)} }

  /* fromage qui se dédouble : la copie voyage d'une tête à l'autre */
  .ds-copy-to-d { animation: ds-copy-d ${d} cubic-bezier(.4,.1,.3,1) forwards; }
  .ds-copy-to-a { animation: ds-copy-a ${d} cubic-bezier(.4,.1,.3,1) forwards; }
  @keyframes ds-copy-d { 0%,34%{opacity:0;transform:translate(0,0)} 40%{opacity:1;transform:translate(0,-10px) scale(1.1)} 58%{opacity:1;transform:translate(160px,0)} 61%,100%{opacity:0;transform:translate(160px,0)} }
  @keyframes ds-copy-a { 0%,34%{opacity:0;transform:translate(0,0)} 40%{opacity:1;transform:translate(0,-10px) scale(1.1)} 58%{opacity:1;transform:translate(-160px,0)} 61%,100%{opacity:0;transform:translate(-160px,0)} }
  .ds-spark { animation: ds-spark ${d} ease-out forwards; }
  @keyframes ds-spark { 0%,34%{opacity:0;transform:scale(.3) rotate(0)} 42%{opacity:1;transform:scale(1.2) rotate(40deg)} 58%{opacity:1;transform:scale(1) rotate(90deg)} 64%,100%{opacity:0} }

  /* choc des champions */
  .ds-clash { animation: ds-clash ${d} ease-out forwards; }
  @keyframes ds-clash { 0%,25%{opacity:0;transform:scale(.3)} 28%{opacity:1;transform:scale(1.3)} 34%{opacity:0;transform:scale(.8)} 39%{opacity:1;transform:scale(1.4)} 50%{opacity:1;transform:scale(1)} 58%,100%{opacity:0} }

  /* vent */
  .ds-wind { animation: ds-wind ${d} linear forwards; }
  @keyframes ds-wind { 0%,28%{opacity:0;transform:translateX(-260px)} 34%{opacity:1} 58%{opacity:1;transform:translateX(160px)} 64%,100%{opacity:0;transform:translateX(260px)} }

  .ds-cap { animation: ds-cap ${d} ease-out forwards; }
  @keyframes ds-cap { 0%,60%{opacity:0;transform:translateY(10px)} 68%,100%{opacity:1;transform:translateY(0)} }
  @media (prefers-reduced-motion: reduce) { .ds *, .ds-cap { animation-duration: 1ms !important; } }
`;

function Chest({ open }: { open: boolean }) {
  return (
    <g>
      <rect x={-30} y={-16} width={60} height={32} rx={4} fill="#B5651D" stroke="#1E2340" strokeWidth={3} />
      <rect x={-30} y={-4} width={60} height={6} fill="#E0A030" stroke="#1E2340" strokeWidth={2} />
      <g className={open ? 'ds-lid-open' : undefined}>
        <path d="M-32 -16 Q0 -42 32 -16 Z" fill="#C97A2A" stroke="#1E2340" strokeWidth={3} strokeLinejoin="round" />
      </g>
      <rect x={-6} y={-10} width={12} height={14} rx={2} fill="#FFD200" stroke="#1E2340" strokeWidth={2} />
    </g>
  );
}

function Side({ who, action, w, wedge, color }: { who: 'a' | 'd'; action: Action; w: WedgeAnim; wedge: string; color: string }) {
  const dir = who === 'a' ? 1 : -1;
  const x = who === 'a' ? 110 : 270;
  const end = END_FACE[action];
  return (
    <g transform={`translate(${x} 170)`}>
      {action === 'fall' && (
        <ellipse className="ds-hole" cx={dir * 30} cy={40} rx={34} ry={9} fill="#1E2340" stroke="#000" strokeWidth={2} />
      )}
      {/* tout ce qui passe sous le sol (le trou) est caché */}
      <clipPath id={`ds-clip-${who}`}><rect x={-200} y={-220} width={400} height={262} /></clipPath>
      <g clipPath={`url(#ds-clip-${who})`}>
        <g className={`ds-${action}`} style={{ ['--dir' as string]: dir }}>
          <Fighter color={color} flip={who === 'd'} end={end} face={action === 'blind' ? 'dsb' : 'ds'} />
          {w !== 'none' && (
            <g transform="translate(0 -70)">
              <g className={`ds-w-${w}`} style={{ ['--dir' as string]: dir }}><MiniWedge color={wedge} /></g>
            </g>
          )}
          {action === 'fall' && (
            <g transform="translate(0 -52)" className="ds-stars">
              <g className="ds-spin">
                {[0, 120, 240].map((a) => (
                  <text key={a} x={Math.round(Math.cos((a * Math.PI) / 180) * 22)} y={Math.round(Math.sin((a * Math.PI) / 180) * 8)}
                    fontSize={16} textAnchor="middle" fill="#FFD200" stroke="#1E2340" strokeWidth={1}>★</text>
                ))}
              </g>
            </g>
          )}
          {(action === 'shrug' || action === 'blind') && (
            <g transform="translate(0 -62)"><g className="ds-q">
              <text textAnchor="middle" fontSize={30} fontWeight={900} fill="#FFFFFF" stroke="#1E2340" strokeWidth={2.5} paintOrder="stroke">?</text>
            </g></g>
          )}
        </g>
      </g>
    </g>
  );
}

function Cams({ aName, dName, aColor, dColor, aBefore, dBefore, aAfter, dAfter, swapped, catName }: {
  aName: string; dName: string; aColor: string; dColor: string;
  aBefore: Record<string, boolean>; dBefore: Record<string, boolean>;
  aAfter: Record<string, boolean>; dAfter: Record<string, boolean>;
  swapped: boolean; catName: string;
}) {
  const rows = [
    { role: 'Attaquant', name: aName, color: aColor, before: aBefore, after: aAfter },
    { role: 'Défenseur', name: dName, color: dColor, before: dBefore, after: dAfter },
  ];
  return (
    <div className="flex gap-10 sm:gap-24 -mt-2">
      {rows.map((x) => {
        const delta = Object.values(x.after).filter(Boolean).length - Object.values(x.before).filter(Boolean).length;
        return (
          <div key={x.role} className="flex flex-col items-center gap-1 rounded-2xl bg-white/90 border-2 border-[#1E2340] px-3 py-2 shadow-[0_3px_0_#1E2340] transition-transform duration-300"
            style={{ transform: swapped && delta > 0 ? 'scale(1.12)' : 'scale(1)' }}>
            <span className="text-[10px] font-black uppercase tracking-wider text-[#4A5275]">{x.role}</span>
            <Camembert parts={swapped ? x.after : x.before} color={x.color} size={92} label={`Fromages de ${x.name}`} />
            <span className="font-black text-sm text-[#1E2340] max-w-[120px] truncate">{x.name}</span>
            <span className={`text-xs font-bold ${!swapped ? 'text-transparent' : delta > 0 ? 'text-[#2E8B57]' : delta < 0 ? 'text-[#D81B60]' : 'text-[#4A5275]'}`}>
              {delta > 0 ? `+1 ${catName}` : delta < 0 ? `−1 ${catName}` : 'inchangé'}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function DuelScene({ spec, cat, catName, aName, dName, aColor, dColor, aParts, dParts, onDone }: {
  spec: DuelSceneSpec; cat: string; catName: string;
  aName: string; dName: string; aColor: string; dColor: string;
  /** fromages de chacun AVANT le duel */
  aParts: Record<string, boolean>; dParts: Record<string, boolean>;
  onDone: () => void;
}) {
  const wedge = CATEGORY_COLORS[cat] ?? '#FFD200';
  const [swapped, setSwapped] = useState(false);
  const doneRef = useRef(onDone); doneRef.current = onDone;
  const aAfter = { ...aParts, [cat]: spec.aOk };
  const dAfter = { ...dParts, [cat]: spec.dOk };

  useEffect(() => {
    if (spec.steal) return; // la bagarre gère ses propres sons et son minutage
    const ts: ReturnType<typeof setTimeout>[] = [];
    const at = (p: number, f: () => void) => ts.push(setTimeout(f, Math.round(SCENE_MS * p)));
    if (spec.a === 'fall' || spec.d === 'fall') at(0.36, () => sfx.timeUp());
    if (spec.prop === 'chest-locked') at(0.45, () => sfx.wrong());
    if (spec.prop === 'wind') at(0.34, () => sfx.lose());
    const anyGain = (!spec.aHas && spec.aOk) || (!spec.dHas && spec.dOk);
    const anyLose = (spec.aHas && !spec.aOk) || (spec.dHas && !spec.dOk);
    at(0.62, () => { setSwapped(true); if (anyGain) sfx.win(); else if (anyLose) sfx.lose(); else sfx.ok(); });
    at(1, () => doneRef.current());
    return () => ts.forEach(clearTimeout);
  }, [spec]);

  if (spec.steal) {
    const aThief = spec.steal === 'a';
    return (
      <StealFight cat={cat} catName={catName} onDone={onDone}
        thiefName={aThief ? aName : dName} victimName={aThief ? dName : aName}
        thiefColor={aThief ? aColor : dColor} victimColor={aThief ? dColor : aColor}
        thiefParts={aThief ? aParts : dParts} victimParts={aThief ? dParts : aParts} />
    );
  }

  const d = `${SCENE_MS}ms`;
  const prop = spec.prop ?? 'none';
  return (
    <div className="fixed inset-0 z-[56] pointer-events-none flex items-center justify-center" role="status" aria-live="polite">
      <style>{CSS(d)}</style>
      <div className="absolute inset-0 bg-[#1E2340]/90 ds-bg" />
      <div className="relative flex flex-col items-center">
        <svg className="ds" width={380} height={250} viewBox="0 0 380 250" style={{ width: 'min(600px, 94vw)', height: 'auto', overflow: 'visible' }} aria-hidden>
          {/* décor central */}
          {(prop === 'chest-open' || prop === 'chest-locked') && (
            <g transform="translate(190 196)">
              <g className="ds-chest">
                <g className="ds-glow" style={{ display: prop === 'chest-open' ? undefined : 'none' }}>
                  <circle r={46} fill="#FFD200" opacity={0.5} />
                </g>
                <g className={prop === 'chest-locked' ? 'ds-shake' : undefined}><Chest open={prop === 'chest-open'} /></g>
                {prop === 'chest-locked' && (
                  <g transform="translate(0 -46)"><g className="ds-lock"><text textAnchor="middle" fontSize={30}>🔒</text></g></g>
                )}
              </g>
              {prop === 'chest-open' && !spec.aHas && spec.aOk && (
                <g className="ds-rise-a"><MiniWedge color={wedge} /></g>
              )}
              {prop === 'chest-open' && !spec.dHas && spec.dOk && (
                <g className="ds-rise-d"><MiniWedge color={wedge} /></g>
              )}
            </g>
          )}
          {(prop === 'clone-to-a' || prop === 'clone-to-d') && (
            <>
              <g transform={`translate(${prop === 'clone-to-d' ? 110 : 270} 100)`}>
                <g className={prop === 'clone-to-d' ? 'ds-copy-to-d' : 'ds-copy-to-a'}><MiniWedge color={wedge} /></g>
              </g>
              <g transform="translate(190 92)"><g className="ds-spark">
                <text textAnchor="middle" fontSize={34}>✨</text>
              </g></g>
            </>
          )}
          {prop === 'clash' && (
            <g transform="translate(190 120)"><g className="ds-clash">
              <path d="M0 -38 L9 -12 L36 -14 L14 2 L26 28 L0 12 L-26 28 L-14 2 L-36 -14 L-9 -12 Z" fill="#FFD200" stroke="#1E2340" strokeWidth={3} strokeLinejoin="round" />
              <text y={-46} textAnchor="middle" fontSize={30} fontWeight={900} fill="#FF5A5F" stroke="#1E2340" strokeWidth={2.5} paintOrder="stroke">TCHAK !</text>
            </g></g>
          )}

          <Side who="a" action={spec.a ?? 'cheer'} w={spec.aW ?? 'none'} wedge={wedge} color={aColor} />
          <Side who="d" action={spec.d ?? 'cheer'} w={spec.dW ?? 'none'} wedge={wedge} color={dColor} />

          {prop === 'wind' && (
            <g className="ds-wind" transform="translate(0 0)">
              {[60, 95, 130].map((y, i) => (
                <path key={y} d={`M${100 + i * 20} ${y} q40 -14 80 0 t80 0`} fill="none" stroke="#FFFFFF" strokeWidth={5} strokeLinecap="round" opacity={0.85} />
              ))}
              <text x={190} y={40} textAnchor="middle" fontSize={30} fontWeight={900} fill="#FFFFFF" stroke="#1E2340" strokeWidth={2.5} paintOrder="stroke">FIOUUU !</text>
            </g>
          )}
        </svg>
        <Cams aName={aName} dName={dName} aColor={aColor} dColor={dColor}
          aBefore={aParts} dBefore={dParts} aAfter={aAfter} dAfter={dAfter} swapped={swapped} catName={catName} />
        <p className="ds-cap mt-3 px-4 text-center font-black text-2xl jeu-sticker max-w-[92vw]">
          {spec.caption(aName, dName, catName)}
        </p>
      </div>
    </div>
  );
}
