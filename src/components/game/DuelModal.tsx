'use client';

// Duel, dans la DA du plateau (crème, contour encre, couleurs vives, mascottes) :
// 1. l'attaquant sélectionne son adversaire (il voit ses fromages), puis confirme « Défier » ;
// 2. il choisit le thème = le fromage en jeu (retour possible vers le choix d'adversaire) ;
// 3. écran VERSUS plein écran façon jeu de combat ;
// 4. même question pour les deux, réponses secrètes, puis révélation.
// Règle : bonne réponse = on gagne (ou garde) le fromage du thème ; mauvaise = on le perd si on l'avait.
import { useEffect, useMemo, useRef, useState } from 'react';
import { sfx } from './sounds';
import { ArrowLeft, Check, Clock, Swords, X } from 'lucide-react';
import { duelStakes } from './board';
import { CATEGORY_COLORS as CAT_HEX, Question } from './types';
import { symbolIcon } from './symbols';
import { Camembert } from './Animations';
import { mascotStandalone } from './boardArt';

export interface DuelPlayer {
  id: number;
  name: string;
  color: string;
  symbol?: string;
  parts: Record<string, boolean>;
}

interface Props {
  attacker: DuelPlayer;
  candidates: DuelPlayer[];
  categories: { category: string; name: string }[];
  categoryColors: Record<string, string>;
  getQuestion: (category: string) => Question | null;
  seconds: number;
  senior: boolean;
  onResolve: (defenderId: number, attackerOk: boolean, defenderOk: boolean, category: string) => void;
}

type Stage = 'choose' | 'theme' | 'vs' | 'handoff1' | 'q1' | 'handoff2' | 'q2' | 'result';

const INK = '#1E2340';
const DUEL_RED = '#E8178A';

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  let r = (n >> 16) & 255; let g = (n >> 8) & 255; let b = n & 255;
  if (k < 0) { r *= 1 + k; g *= 1 + k; b *= 1 + k; } else { r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
  const h = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function Mascot({ cat, size }: { cat: string; size: number }) {
  return <span className="block shrink-0" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: mascotStandalone(cat) }} aria-hidden />;
}

/** Médaillon du joueur : pastille de sa couleur, son symbole, contour encre. */
function Avatar({ p, size }: { p: DuelPlayer; size: number }) {
  const SymIcon = symbolIcon(p.symbol).Icon;
  return (
    <span className="grid place-items-center rounded-full shrink-0"
      style={{ width: size, height: size, background: p.color, border: `${Math.max(3, size / 22)}px solid ${INK}`, boxShadow: `0 ${Math.max(3, size / 18)}px 0 ${INK}` }}>
      {p.symbol && p.symbol !== 'none'
        ? <SymIcon size={size * 0.46} color={INK} strokeWidth={2.4} />
        : <span className="font-black" style={{ color: INK, fontSize: size * 0.36 }}>{p.name.slice(0, 2).toUpperCase()}</span>}
    </span>
  );
}

function wedgeCount(p: DuelPlayer) { return Object.values(p.parts).filter(Boolean).length; }

function PlayerTile({ p, names, selected, onClick }: {
  p: DuelPlayer; names: { category: string; name: string }[]; selected?: boolean; onClick?: () => void;
}) {
  const n = wedgeCount(p);
  return (
    <button onClick={onClick} disabled={!onClick}
      className={`relative w-full text-left rounded-[22px] bg-white px-4 py-3.5 transition-all ${onClick ? 'cursor-pointer hover:-translate-y-0.5' : 'cursor-default'}`}
      style={{
        border: `3px solid ${INK}`,
        boxShadow: selected ? `0 0 0 4px ${p.color}, 0 7px 0 4px ${INK}` : `0 5px 0 ${INK}`,
        transform: selected ? 'translateY(-3px)' : undefined,
      }}
      aria-pressed={selected}>
      {selected && (
        <span className="absolute -top-3 -right-3 grid place-items-center w-9 h-9 rounded-full" style={{ background: '#5DBB46', border: `3px solid ${INK}` }}>
          <Check size={18} color="#fff" strokeWidth={4} />
        </span>
      )}
      <span className="flex items-center gap-3">
        <Avatar p={p} size={50} />
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-black truncate" style={{ color: INK }}>{p.name}</span>
          <span className="block text-xs font-bold text-[#5B6385]">{n} fromage{n > 1 ? 's' : ''} sur 6</span>
        </span>
        <Camembert parts={p.parts} color={p.color} size={52} />
      </span>
      <span className="mt-2.5 flex flex-wrap gap-1.5 min-h-[22px]">
        {n === 0 && <span className="text-xs font-bold text-[#8A90AD]">Aucun fromage pour l’instant</span>}
        {names.filter((c) => p.parts[c.category]).map((c) => (
          <span key={c.category} className="text-[11px] rounded-full px-2 py-0.5 font-black text-white"
            style={{ background: CAT_HEX[c.category], border: `2px solid ${INK}` }}>{c.name}</span>
        ))}
      </span>
    </button>
  );
}

// ─── écran VERSUS plein écran ───────────────────────────────────────────────
function VersusScreen({ attacker, defender, cat, catName, catColor, attHas, defHas, onDone }: {
  attacker: DuelPlayer; defender: DuelPlayer; cat: string; catName: string; catColor: string;
  attHas: boolean; defHas: boolean; onDone: () => void;
}) {
  const [canSkip, setCanSkip] = useState(false);
  // taille des médaillons selon la largeur de l'écran (téléphone : plus petits, rien ne se chevauche)
  const [avatar] = useState(() => (typeof window === 'undefined' ? 170 : Math.round(Math.max(88, Math.min(170, window.innerWidth * 0.26)))));
  useEffect(() => {
    sfx.versus();
    const a = setTimeout(() => setCanSkip(true), 1200);
    const b = setTimeout(onDone, 4200);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [onDone]);

  // la coupure en éclair : mêmes points pour les deux moitiés et pour l'éclair dessiné
  const ZIG = [[57, 0], [53, 22], [56, 24], [50, 48], [54, 50], [47, 76], [50, 78], [43, 100]];
  const zigPts = ZIG.map(([x, y]) => `${x},${y}`).join(' ');
  const zigCss = ZIG.map(([x, y]) => `${x}% ${y}%`).join(', ');
  const half = (p: DuelPlayer, left: boolean) => ({
    clipPath: left ? `polygon(0 0, ${zigCss}, 0 100%)` : `polygon(${zigCss}, 100% 100%, 100% 0)`,
    background: `radial-gradient(circle at ${left ? '25%' : '75%'} 42%, ${shade(p.color, 0.3)} 0%, ${p.color} 38%, ${shade(p.color, -0.35)} 100%)`,
  });
  const speedLines = (reverse: boolean) => (
    <div className={`absolute inset-0 ${reverse ? 'animate-[vs-speed_1.2s_linear_infinite_reverse]' : 'animate-[vs-speed_1.2s_linear_infinite]'}`}
      style={{ background: 'repeating-linear-gradient(115deg, rgba(255,255,255,.18) 0 14px, transparent 14px 46px)', backgroundSize: '200px 100%' }} />
  );
  const fighter = (p: DuelPlayer, role: string, delay: string) => (
    <div className="flex flex-col items-center gap-3 animate-[vs-fighter_0.45s_ease-out_both]" style={{ animationDelay: delay }}>
      <span className="text-xs md:text-sm font-black tracking-[0.25em] px-3 py-1 rounded-full bg-white" style={{ color: INK, border: `3px solid ${INK}` }}>{role}</span>
      <div className="animate-[vs-idle_1.6s_ease-in-out_infinite]" style={{ animationDelay: '1s' }}>
        <Avatar p={p} size={avatar} />
      </div>
      <span className="jeu-sticker font-black text-center leading-none max-w-[38vw] truncate" style={{ fontSize: 'clamp(26px, 5.2vw, 56px)' }}>{p.name}</span>
      <span className="rounded-full bg-white p-1" style={{ border: `3px solid ${INK}` }}><Camembert parts={p.parts} color={p.color} size={58} /></span>
    </div>
  );
  const line = (p: DuelPlayer, has: boolean) => (
    <span className="flex items-center gap-1.5 text-[13px] font-bold" style={{ color: INK }}>
      <span className="w-3 h-3 rounded-full shrink-0" style={{ background: p.color, border: `2px solid ${INK}` }} />
      {p.name} {has ? 'l’a : il peut le perdre' : 'ne l’a pas : il peut le gagner'}
    </span>
  );

  return (
    <div className="fixed inset-0 z-[60] overflow-hidden jeu select-none" role="dialog" aria-modal="true"
      aria-label={`${attacker.name} contre ${defender.name}`} onClick={() => canSkip && onDone()} style={{ background: INK }}>
      <div className="absolute inset-0 animate-[vs-shake_0.5s_ease-out_0.55s_both]">
        <div className="absolute inset-0 animate-[vs-left-in_0.45s_cubic-bezier(.2,.9,.3,1.2)_both]" style={half(attacker, true)}>{speedLines(false)}</div>
        <div className="absolute inset-0 animate-[vs-right-in_0.45s_cubic-bezier(.2,.9,.3,1.2)_both]" style={half(defender, false)}>{speedLines(true)}</div>

        {/* éclair en diagonale */}
        <svg className="absolute inset-0 w-full h-full origin-top animate-[vs-bolt_0.3s_ease-out_0.35s_both]" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <polyline points={zigPts} fill="none" stroke={INK} strokeWidth="2.6" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 16 }} strokeLinejoin="round" />
          <polyline points={zigPts} fill="none" stroke="#FFD200" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 8 }} strokeLinejoin="round" className="animate-[vs-flicker_0.6s_linear_infinite]" />
          <polyline points={zigPts} fill="none" stroke="#FFFFFF" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 3 }} strokeLinejoin="round" />
        </svg>

        {/* combattants */}
        <div className="absolute inset-0 grid grid-cols-2 items-center pb-[18vh] md:pb-[14vh]">
          <div className="flex justify-center pr-[6vw]">{fighter(attacker, 'ATTAQUANT', '0.3s')}</div>
          <div className="flex justify-center pl-[6vw]">{fighter(defender, 'DÉFENSEUR', '0.4s')}</div>
        </div>

        {/* VS qui claque */}
        <div className="absolute left-1/2 top-[40%] -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          <span className="block font-black italic leading-none animate-[vs-slam_0.5s_cubic-bezier(.3,1.4,.5,1)_0.5s_both]"
            style={{
              fontSize: 'clamp(84px, 15vw, 190px)', color: '#FFD200',
              textShadow: `5px 0 0 ${INK}, -5px 0 0 ${INK}, 0 5px 0 ${INK}, 0 -5px 0 ${INK}, 4px 4px 0 ${INK}, -4px -4px 0 ${INK}, 4px -4px 0 ${INK}, -4px 4px 0 ${INK}, 0 12px 0 ${INK}`,
            }}>VS</span>
        </div>

        {/* thème en jeu qui tombe */}
        <div className="absolute left-1/2 bottom-[5vh] w-[min(92vw,460px)] animate-[vs-drop_0.5s_cubic-bezier(.3,1.4,.5,1)_1.25s_both]">
          <div className="jeu-panel flex items-center gap-3 px-4 py-3" style={{ borderRadius: 24 }}>
            <Mascot cat={cat} size={78} />
            <div className="min-w-0">
              <p className="text-[11px] font-black tracking-[0.2em] text-[#5B6385]">FROMAGE EN JEU</p>
              <p className="text-xl md:text-2xl font-black leading-tight" style={{ color: catColor === '#FFD200' ? '#C79A00' : catColor }}>{catName}</p>
              <div className="mt-1 grid gap-0.5">{line(attacker, attHas)}{line(defender, defHas)}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute inset-0 bg-white pointer-events-none animate-[vs-flash_0.6s_ease-out_0.55s_both]" aria-hidden />
      {canSkip && <p className="absolute top-3 right-4 text-xs font-bold text-white/80">Touchez pour continuer</p>}
    </div>
  );
}

export default function DuelModal({
  attacker, candidates, categories, categoryColors, getQuestion, seconds, senior, onResolve,
}: Props) {
  const autoPick = candidates.length === 1; // à 2 joueurs : adversaire automatique
  const [stage, setStage] = useState<Stage>(autoPick ? 'theme' : 'choose');
  const [category, setCategory] = useState<string>('');
  const [question, setQuestion] = useState<Question | null>(null);
  const categoryName = categories.find((c) => c.category === category)?.name ?? '';
  const categoryColor = category ? categoryColors[category] : DUEL_RED;
  const [defender, setDefender] = useState<DuelPlayer | null>(autoPick ? candidates[0] : null);
  const [chosenId, setChosenId] = useState<number | null>(autoPick ? candidates[0].id : null);
  const [attackerOk, setAttackerOk] = useState(false);
  const [defenderOk, setDefenderOk] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [timeLeft, setTimeLeft] = useState(seconds);

  const baseText = senior ? 'text-[22px]' : 'text-base md:text-lg';

  const order = useMemo(() => {
    if (!question) return [];
    const idx = question.options.map((_, i) => i);
    for (let k = idx.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [idx[k], idx[j]] = [idx[j], idx[k]];
    }
    return idx;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question, stage === 'q1' ? 'a' : 'b']);

  const timerArmed = useRef(false);
  useEffect(() => {
    if (seconds === 0 || (stage !== 'q1' && stage !== 'q2')) return;
    setTimeLeft(seconds);
    timerArmed.current = false;
    const t = setInterval(() => {
      timerArmed.current = true;
      setTimeLeft((s) => Math.max(s - 1, 0));
    }, 1000);
    return () => clearInterval(t);
  }, [stage, seconds]);

  // bip des 10 dernières secondes
  useEffect(() => {
    if (seconds === 0 || (stage !== 'q1' && stage !== 'q2') || !timerArmed.current) return;
    if (timeLeft <= 10 && timeLeft > 0) sfx.beep(timeLeft <= 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft]);

  const recordAnswer = (idx: number | null) => {
    if (!question) return;
    const ok = idx === question.answer;
    if (idx === null) sfx.timeUp(); else sfx.pop();
    if (stage === 'q1') { setAttackerOk(ok); setStage('handoff2'); }
    else if (stage === 'q2') { setDefenderOk(ok); setStage('result'); }
  };

  useEffect(() => {
    if (timerArmed.current && timeLeft === 0 && (stage === 'q1' || stage === 'q2') && seconds > 0) recordAnswer(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft, stage]);

  const confirmDefender = () => {
    const p = candidates.find((c) => c.id === chosenId);
    if (!p) return;
    setDefender(p);
    setStage('theme');
  };

  const pickTheme = (cat: string) => {
    const q = getQuestion(cat);
    if (!q) return;
    setCategory(cat);
    setQuestion(q);
    setStage('vs');
  };

  const vsDone = useRef(false);
  const endVersus = useMemo(() => () => {
    if (vsDone.current) return;
    vsDone.current = true;
    setStage('handoff1');
  }, []);

  if (stage === 'vs' && defender) {
    return (
      <VersusScreen attacker={attacker} defender={defender} cat={category} catName={categoryName} catColor={categoryColor}
        attHas={!!attacker.parts[category]} defHas={!!defender.parts[category]} onDone={endVersus} />
    );
  }

  const stakes = duelStakes(!!attacker.parts[category], !!defender?.parts[category], attackerOk, defenderOk);
  const resultTitle = attackerOk && !defenderOk ? `${attacker.name} gagne le duel !`
    : !attackerOk && defenderOk ? `${defender?.name} gagne le duel !`
      : attackerOk && defenderOk ? 'Égalité : les deux ont trouvé !' : 'Personne n’a trouvé…';
  const outcome = (gain: boolean, lose: boolean, ok: boolean) =>
    gain ? { txt: `+ fromage ${categoryName}`, bg: '#5DBB46' }
      : lose ? { txt: `− fromage ${categoryName}`, bg: '#E8178A' }
        : ok ? { txt: 'garde son fromage', bg: '#12A9E8' } : { txt: 'rien ne change', bg: '#8A90AD' };

  const headerTitle = stage === 'choose' ? 'Choisis ton adversaire'
    : stage === 'theme' ? 'Choisis le thème'
      : stage === 'result' ? 'Résultat du duel' : `Duel · ${categoryName}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 md:p-6 jeu bg-[#1E2340]/75 backdrop-blur-[2px]" role="dialog" aria-modal="true" aria-label="Duel">
      <div key={stage} className="jeu-panel w-full max-w-2xl max-h-[94vh] overflow-y-auto animate-[jeu-pop_0.3s_ease-out]">
        {/* bandeau */}
        <div className="relative flex items-center justify-between gap-3 px-5 py-3 rounded-t-[22px]"
          style={{ background: categoryColor, borderBottom: `4px solid ${INK}` }}>
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="grid place-items-center w-9 h-9 rounded-full bg-white shrink-0" style={{ border: `3px solid ${INK}` }}>
              <Swords size={18} color={INK} strokeWidth={2.6} />
            </span>
            <span className="jeu-sticker text-xl md:text-2xl font-black truncate">{headerTitle}</span>
          </span>
          {(stage === 'q1' || stage === 'q2') && seconds > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-white px-3 py-1 font-black shrink-0"
              style={{ border: `3px solid ${INK}`, color: timeLeft <= 5 ? '#E8178A' : INK }}>
              <Clock size={16} strokeWidth={3} aria-hidden /> {timeLeft} s
            </span>
          )}
        </div>

        <div className="p-5 md:p-6">
          {/* ── 1. choix de l'adversaire : sélection puis confirmation ── */}
          {stage === 'choose' && (
            <div>
              <p className="text-[15px] font-bold mb-4 text-[#4A5275]">
                <span className="font-black" style={{ color: INK }}>{attacker.name}</span>, qui veux-tu défier ? Regarde ses fromages, touche sa carte, puis valide.
              </p>
              <div className="grid sm:grid-cols-2 gap-4">
                {candidates.map((c) => (
                  <PlayerTile key={c.id} p={c} names={categories} selected={chosenId === c.id} onClick={() => setChosenId(c.id)} />
                ))}
              </div>
              <div className="mt-6 flex justify-center">
                <button onClick={confirmDefender} disabled={chosenId === null}
                  className="jeu-btn px-7 py-3 min-h-[52px] text-lg text-white flex items-center gap-2" style={{ background: DUEL_RED }}>
                  <Swords size={20} strokeWidth={2.8} />
                  {chosenId === null ? 'Choisis un adversaire' : `Défier ${candidates.find((c) => c.id === chosenId)?.name}`}
                </button>
              </div>
            </div>
          )}

          {/* ── 2. choix du thème = fromage en jeu ── */}
          {stage === 'theme' && defender && (
            <div>
              {!autoPick && (
                <button onClick={() => setStage('choose')}
                  className="jeu-btn mb-4 inline-flex items-center gap-1.5 bg-white px-3 py-1.5 text-sm" style={{ color: INK }}>
                  <ArrowLeft size={16} strokeWidth={3} /> Changer d’adversaire
                </button>
              )}
              <div className="flex items-center justify-center gap-4 mb-4">
                <span className="flex flex-col items-center gap-1"><Avatar p={attacker} size={54} /><span className="text-sm font-black max-w-[110px] truncate">{attacker.name}</span></span>
                <span className="text-3xl font-black italic" style={{ color: DUEL_RED, textShadow: `2px 2px 0 ${INK}` }}>VS</span>
                <span className="flex flex-col items-center gap-1"><Avatar p={defender} size={54} /><span className="text-sm font-black max-w-[110px] truncate">{defender.name}</span></span>
              </div>
              <p className="text-[15px] font-bold mb-4 text-center text-[#4A5275]">Le thème choisi, c’est le fromage en jeu. Bonne réponse : on le gagne. Mauvaise : on le perd si on l’avait.</p>
              <div className="grid sm:grid-cols-2 gap-3">
                {categories.map((c) => {
                  const col = categoryColors[c.category];
                  const aHas = !!attacker.parts[c.category];
                  const dHas = !!defender.parts[c.category];
                  return (
                    <button key={c.category} onClick={() => pickTheme(c.category)}
                      className="jeu-btn flex items-center gap-2.5 bg-white px-2.5 py-2 text-left" style={{ borderColor: INK }}>
                      <span className="grid place-items-center rounded-[14px] shrink-0" style={{ background: col, width: 58, height: 58, border: `3px solid ${INK}` }}>
                        <Mascot cat={c.category} size={52} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[15px] font-black leading-tight" style={{ color: INK }}>{c.name}</span>
                        <span className="block text-[11.5px] font-bold text-[#5B6385] leading-snug">
                          Toi : {aHas ? 'à défendre' : 'à gagner'} · {defender.name} : {dHas ? 'à défendre' : 'à gagner'}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── 3. passe-relais ── */}
          {(stage === 'handoff1' || stage === 'handoff2') && defender && (() => {
            const who = stage === 'handoff1' ? attacker : defender;
            return (
              <div className="text-center py-4 flex flex-col items-center">
                <p className="text-[15px] font-bold text-[#4A5275] mb-4">
                  {stage === 'handoff1' ? 'L’attaquant répond en premier. Passe l’appareil à' : `${attacker.name} a répondu en secret. Passe l’appareil à`}
                </p>
                <div className="animate-[vs-idle_1.6s_ease-in-out_infinite]"><Avatar p={who} size={96} /></div>
                <p className="text-3xl font-black mt-3 mb-6" style={{ color: INK }}>{who.name}</p>
                <button onClick={() => { setSelected(null); setStage(stage === 'handoff1' ? 'q1' : 'q2'); }}
                  className="jeu-btn px-8 py-3 min-h-[52px] text-lg" style={{ background: '#FFD200', color: INK }}>
                  Je suis prêt !
                </button>
              </div>
            );
          })()}

          {/* ── 4. question (réponse secrète) ── */}
          {(stage === 'q1' || stage === 'q2') && question && (
            <>
              <p className="text-sm font-black mb-2" style={{ color: '#5B6385' }}>
                Au tour de {stage === 'q1' ? attacker.name : defender?.name}
              </p>
              <h2 className={`${baseText} font-black mb-5`} style={{ color: INK }}>{question.question}</h2>
              <div className="grid gap-3">
                {order.map((origIdx, pos) => {
                  const isChosen = origIdx === selected;
                  return (
                    <button key={origIdx} onClick={() => { setSelected(origIdx); recordAnswer(origIdx); }}
                      className={`jeu-btn w-full text-left px-4 py-3 min-h-[52px] ${baseText}`}
                      style={{ background: isChosen ? '#FFE680' : '#FFFFFF', color: INK, fontWeight: 800 }}>
                      <span className="inline-flex items-center gap-3">
                        <span className="shrink-0 w-8 h-8 rounded-full grid place-items-center text-sm font-black text-white"
                          style={{ background: categoryColor, border: `2.5px solid ${INK}` }}>{pos + 1}</span>
                        {question.options[origIdx]}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-4 text-xs font-bold text-[#8A90AD]">Ta réponse reste secrète : elle sera révélée aux deux joueurs à la fin.</p>
            </>
          )}

          {/* ── 5. révélation ── */}
          {stage === 'result' && defender && question && (
            <div className="text-center">
              <p className="text-2xl md:text-3xl font-black mb-5" style={{ color: INK }}>{resultTitle}</p>
              <div className="grid grid-cols-2 gap-3 mb-5">
                {([[attacker, attackerOk, outcome(stakes.attackerGain, stakes.attackerLose, attackerOk)],
                  [defender, defenderOk, outcome(stakes.defenderGain, stakes.defenderLose, defenderOk)]] as const).map(([p, ok, o]) => (
                  <div key={p.id} className="rounded-[20px] bg-white px-3 py-4 flex flex-col items-center gap-2" style={{ border: `3px solid ${INK}`, boxShadow: `0 5px 0 ${INK}` }}>
                    <span className="relative">
                      <Avatar p={p} size={64} />
                      <span className="absolute -bottom-1 -right-2 grid place-items-center w-8 h-8 rounded-full"
                        style={{ background: ok ? '#5DBB46' : '#E8178A', border: `3px solid ${INK}` }}>
                        {ok ? <Check size={16} color="#fff" strokeWidth={4} /> : <X size={16} color="#fff" strokeWidth={4} />}
                      </span>
                    </span>
                    <span className="font-black text-lg truncate max-w-full" style={{ color: INK }}>{p.name}</span>
                    <span className="text-[13px] font-black text-white rounded-full px-3 py-1" style={{ background: o.bg, border: `2.5px solid ${INK}` }}>{o.txt}</span>
                  </div>
                ))}
              </div>

              <div className="text-left rounded-[20px] p-4 mb-5" style={{ background: '#E9F7EC', border: `3px solid ${INK}` }}>
                <p className="text-xs font-black tracking-wider text-[#3B7A2E] mb-1">LA BONNE RÉPONSE</p>
                <p className={`${baseText} font-black`} style={{ color: INK }}>{question.options[question.answer]}</p>
                <p className="text-sm font-semibold mt-2 text-[#3D4466]">{question.explanation}</p>
                <p className="mt-1.5 text-xs font-bold text-[#6B7394]">Source : {question.source}</p>
              </div>

              <button onClick={() => onResolve(defender.id, attackerOk, defenderOk, category)}
                className="jeu-btn px-8 py-3 min-h-[52px] text-lg" style={{ background: '#FFD200', color: INK }}>
                Terminer le duel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
