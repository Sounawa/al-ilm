'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { sfx } from './sounds';
import { BookOpenText, CheckCircle2, ChevronDown, Clock, Filter, Lightbulb, RefreshCw, Search, ShieldAlert, Sparkles, XCircle } from 'lucide-react';
import { BADGE_META, Badge, JokerCard, JokerKind, Level, Question } from './types';
import { buildHint } from './board';

interface Props {
  question: Question;
  categoryName: string;
  categoryColor: string;
  playerName: string;
  senior: boolean;
  seniorSize?: 22 | 26;
  seconds: number; // 0 = sans limite
  jokers: JokerCard[];
  showDeep?: boolean;            // niveau Étudiant : « Pour aller plus loin » sur les questions Discuté
  arabicSimplified?: boolean;    // arabe simplifié : la phonétique passe au premier plan
  level?: Level;                 // niveau du joueur : traduction française seulement en Enfant
  onConsumeJoker: (kind: JokerKind) => void;
  onResolve: (correct: boolean, timedOut: boolean) => void;
}

export default function QuestionModal({
  question, categoryName, categoryColor, playerName, senior, seniorSize = 22, seconds,
  jokers, showDeep, arabicSimplified, level, onConsumeJoker, onResolve,
}: Props) {
  const [selected, setSelected] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [eliminated, setEliminated] = useState<number[]>([]);
  const [secondUsed, setSecondUsed] = useState(false);
  const [timeLeft, setTimeLeft] = useState(seconds);
  const [jokersLeft, setJokersLeft] = useState<JokerCard[]>(jokers);
  const [deepOpen, setDeepOpen] = useState(false);
  const [hintText, setHintText] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false); // sélection des jokers en cartes (retour ami)

  const baseText = senior ? (seniorSize === 26 ? 'text-[26px]' : 'text-[22px]') : 'text-base md:text-lg';

  // bruitages : bip à chaque seconde des 10 dernières, buzzer à 0, son juste / faux à la révélation
  useEffect(() => {
    if (seconds === 0 || revealed) return;
    if (timeLeft <= 10 && timeLeft > 0) sfx.beep(timeLeft <= 3);
  }, [timeLeft, seconds, revealed]);
  useEffect(() => {
    if (!revealed) return;
    if (selected === question.answer) sfx.right();
    else if (selected === -1) sfx.timeUp();
    else sfx.wrong();
  }, [revealed]);

  // chrono
  useEffect(() => {
    if (seconds === 0 || revealed) return;
    const t = setInterval(() => {
      setTimeLeft((s) => {
        if (s <= 1) {
          clearInterval(t);
          setRevealed(true);
          setSelected(-1); // temps écoulé
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [seconds, revealed]);

  const wrongOptions = useMemo(
    () => question.options.map((_, i) => i).filter((i) => i !== question.answer),
    [question],
  );

  // ordre d'affichage mélangé à chaque question : empêche de mémoriser les positions
  const order = useMemo(() => {
    const idx = question.options.map((_, i) => i);
    for (let k = idx.length - 1; k > 0; k--) {
      const j = Math.floor(Math.random() * (k + 1));
      [idx[k], idx[j]] = [idx[j], idx[k]];
    }
    return idx;
  }, [question]);

  const applyJoker = useCallback((kind: JokerKind) => {
    if (revealed) return;
    const card = jokersLeft.find((j) => j.kind === kind);
    if (!card) return;
    setJokersLeft((js) => js.filter((j) => j.kind !== kind));
    onConsumeJoker(kind);
    if (kind === 'fifty') {
      const pick = wrongOptions.sort(() => Math.random() - 0.5).slice(0, 2);
      setEliminated((e) => [...new Set([...e, ...pick])]);
    } else if (kind === 'hint') {
      // indice contextuel : aide à réfléchir, ne donne JAMAIS la réponse (retour ami)
      setHintText(buildHint(question));
    } else if (kind === 'second') {
      setSecondUsed(false); // s'activera à la première erreur
    }
  }, [revealed, jokersLeft, wrongOptions, onConsumeJoker, question]);

  const choose = (i: number) => {
    if (revealed || eliminated.includes(i)) return;
    if (i === question.answer) {
      setSelected(i);
      setRevealed(true);
    } else if (jokersLeft.some((j) => j.kind === 'second')) {
      // seconde chance : on consomme le joker, on réessaie
      setJokersLeft((js) => js.filter((j) => j.kind !== 'second'));
      onConsumeJoker('second');
      setSecondUsed(true);
      setEliminated((e) => [...e, i]);
      sfx.wrong();
    } else {
      setSelected(i);
      setRevealed(true);
    }
  };

  const finish = (timedOut: boolean) => onResolve(selected === question.answer, timedOut);

  const badge = BADGE_META[question.badge];
  const BadgeIcon = question.badge === 'sahih' ? CheckCircle2
    : question.badge === 'etabli' ? BookOpenText
    : question.badge === 'hasan' ? ShieldAlert
    : Search;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E2340]/70 backdrop-blur-[2px] jeu p-3 md:p-6" role="dialog" aria-modal="true" aria-label="Question">
      <div className="jeu-panel w-full max-w-2xl max-h-full overflow-y-auto animate-[jeu-pop_0.3s_ease-out]">
        {/* en-tête — texte adaptatif : sombre sur les couleurs claires (or, sable), blanc sinon */}
        <div className="flex items-center justify-between px-5 py-3 rounded-t-[22px] border-b-4 border-[#1E2340]" style={{ background: categoryColor }}>
          <div className="flex items-center gap-3">
            <span className="jeu-sticker text-xl md:text-2xl font-black">{categoryName}</span>
            <span className="flex items-center gap-1.5 text-xs font-extrabold bg-white text-[#1E2340] rounded-full px-2.5 py-0.5 border-2 border-[#1E2340]">
              <BadgeIcon size={15} aria-hidden />
              {badge.label}
            </span>
          </div>
          {seconds > 0 && !revealed && (
            <span className={`flex items-center gap-1 font-black bg-white rounded-full px-3 py-1 border-[3px] border-[#1E2340] ${timeLeft <= 10 ? 'animate-pulse text-[#C2185B]' : 'text-[#1E2340]'}`}>
              <Clock size={16} aria-hidden /> {Math.max(timeLeft, 0)} s
            </span>
          )}
        </div>

        <div className="p-5 md:p-6">
          <p className="text-sm font-extrabold text-[#4A5275] mb-2">Question pour {playerName}</p>
          <p className="text-xs mb-3 inline-flex items-center gap-1.5 rounded-full border-2 px-2.5 py-1"
            style={{ color: badge.color, borderColor: badge.color + '55', background: badge.color + '12' }}>
            <BadgeIcon size={13} aria-hidden /> Fiabilité : {badge.label} — {badge.desc}
          </p>
          <h2 className={`${baseText} leading-relaxed font-black text-[#1E2340] mb-5`}>{question.question}</h2>

          <div className="grid gap-2.5" role="group" aria-label="Réponses">
            {order.map((origIdx, pos) => {
              const opt = question.options[origIdx];
              const isAnswer = origIdx === question.answer;
              const isChosen = origIdx === selected;
              const isEliminated = eliminated.includes(origIdx);
              let cls = 'bg-white hover:-translate-y-0.5';
              if (revealed && isAnswer) cls = 'bg-[#BDEBB2]';
              else if (revealed && isChosen) cls = 'bg-[#FFC2D6]';
              else if (isEliminated) cls = 'bg-white opacity-40 line-through pointer-events-none';
              return (
                <button
                  key={origIdx}
                  onClick={() => choose(origIdx)}
                  disabled={revealed || isEliminated}
                  className={`w-full text-left rounded-[18px] border-[3px] border-[#1E2340] shadow-[0_4px_0_#1E2340] px-4 py-3 min-h-[52px] font-bold transition-all ${cls} ${baseText} text-[#1E2340]`}
                >
                  <span className="inline-flex items-center gap-2.5 w-full">
                    <span className="shrink-0 w-8 h-8 rounded-full border-[2.5px] border-[#1E2340] grid place-items-center text-sm font-black text-white" style={{ background: categoryColor }}>
                      {pos + 1}
                    </span>
                    <span className="flex-1">{opt}</span>
                    {revealed && isAnswer && <CheckCircle2 size={20} className="text-[#2E8B57] shrink-0" aria-hidden />}
                    {revealed && isChosen && !isAnswer && <XCircle size={20} className="text-[#C2185B] shrink-0" aria-hidden />}
                  </span>
                </button>
              );
            })}
          </div>

          {/* jokers */}
          {!revealed && hintText && (
            <div className="mt-4 rounded-xl border-2 border-[#1E2340]/50 bg-[#FFD200]/30 px-4 py-3 flex items-start gap-2.5" role="note">
              <Lightbulb size={18} className="text-[#A86F00] shrink-0 mt-0.5" aria-hidden />
              <p className="text-sm text-[#A86F00] leading-relaxed">{hintText}</p>
            </div>
          )}
          {/* jokers : un seul bouton « Mes jokers » qui ouvre les CARTES détaillées (retour ami) */}
          {!revealed && (
            <div className="mt-4 flex flex-col items-start gap-1.5">
              <button
                onClick={() => jokersLeft.length > 0 && setPickerOpen(true)}
                disabled={jokersLeft.length === 0}
                aria-label={jokersLeft.length > 0 ? `Ouvrir mes ${jokersLeft.length} joker(s)` : 'Aucun joker disponible'}
                title={jokersLeft.length > 0 ? 'Voir mes cartes jokers' : 'Aucun joker en réserve — il faut répondre sans aide !'}
                className={`inline-flex items-center gap-2 rounded-xl border-2 px-4 py-2 min-h-[44px] text-sm font-semibold transition-colors ${
                  jokersLeft.length > 0
                    ? 'border-[#1E2340] bg-[#FFD200] text-[#1E2340] shadow-[0_3px_0_#1E2340]'
                    : 'border-[#1E2340]/20 text-[#6B7394] opacity-70 cursor-not-allowed'
                }`}
              >
                <Sparkles size={16} aria-hidden />
                {jokersLeft.length > 0 ? `Mes jokers (${jokersLeft.length})` : 'Aucun joker'}
              </button>
              {jokersLeft.length === 0 && (
                <p className="text-xs text-[#6B7394]">Pas de joker en réserve — il faut répondre sans aide. Gagnez-en sur les cases AVANTAGE !</p>
              )}
            </div>
          )}

          {/* cartes jokers : « Joker 1 — voici l'utilité », etc. */}
          {pickerOpen && (
            <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#1E2340]/70 backdrop-blur-[2px] jeu p-4" role="dialog" aria-modal="true" aria-label="Choisir un joker">
              <div className="jeu-panel p-5 w-full max-w-md shadow-2xl max-h-[88vh] overflow-y-auto">
                <p className="text-xs uppercase tracking-widest text-[#4A5275]">Vos cartes jokers</p>
                <h3 className="text-xl font-black text-[#1E2340] mb-1">Choisissez le joker à utiliser</h3>
                <p className="text-xs text-[#6B7394] mb-4">Un joker utilisé est dépensé pour toute la partie — choisissez bien le moment.</p>
                <div className="grid gap-3">
                  {jokersLeft.map((j, i) => {
                    const JIcon = j.kind === 'fifty' ? Filter : j.kind === 'hint' ? Lightbulb : RefreshCw;
                    return (
                      <button key={j.kind}
                        onClick={() => { setPickerOpen(false); applyJoker(j.kind); }}
                        className="text-left rounded-xl border-2 border-[#1E2340]/60 bg-[#FFD200]/25 px-4 py-3 hover:bg-[#FFD200]/50 transition-colors flex items-start gap-3">
                        <span className="w-10 h-10 rounded-xl grid place-items-center bg-[#FFD200]/50 text-[#A86F00] shrink-0" aria-hidden>
                          <JIcon size={20} />
                        </span>
                        <span className="min-w-0">
                          <span className="block font-bold text-[#1E2340]">Joker {i + 1} — {j.label}</span>
                          <span className="block text-sm text-[#4A5275]">{j.desc}</span>
                          <span className="block text-xs text-[#A86F00] mt-1">Touchez pour l’utiliser maintenant</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <button onClick={() => setPickerOpen(false)} className="mt-4 w-full rounded-xl border-2 border-[#1E2340]/20 text-[#4A5275] py-2.5 min-h-[44px]">
                  Fermer — je réponds sans joker
                </button>
              </div>
            </div>
          )}
          {!revealed && secondUsed && (
            <p className="mt-3 text-[#A86F00] text-sm">Seconde chance utilisée — réessaie !</p>
          )}

          {/* explication systématique */}
          {revealed && (
            <div className="mt-5 rounded-[18px] bg-white border-[3px] border-[#1E2340] p-4">
              <p className={`${senior ? 'text-lg' : 'text-[15px]'} text-[#1E2340] leading-relaxed`}>
                {selected === question.answer
                  ? 'Bonne réponse ! '
                  : selected === -1
                    ? 'Temps écoulé. '
                    : 'Ce n\'était pas la bonne. '}
                {question.explanation}
              </p>
              <p className="mt-2 text-xs text-[#4A5275]">
                <span className="inline-flex items-center gap-1" style={{ color: badge.color }}>
                  <BadgeIcon size={13} aria-hidden /> {badge.desc}
                </span>
                {' — Source : '}
                {question.source}
              </p>
              {(question.terms?.length ?? 0) > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {(question.terms ?? []).map((t, ti) => (
                    <span key={`${t.translit}-${ti}`} className="inline-flex items-center gap-2 rounded-lg bg-white border-2 border-[#1E2340]/20 px-2.5 py-1.5 text-sm text-[#1E2340]">
                      {/* règle : mot arabe = écriture arabe + (phonétique). Traduction française
                          UNIQUEMENT pour le niveau Débutant (sinon elle donne la réponse). */}
                      <span dir="rtl" className={arabicSimplified ? 'text-sm text-[#4A5275]' : 'text-base'} style={{ fontFamily: "'Noto Naskh Arabic', 'Amiri', serif" }}>{t.ar}</span>
                      <span className={arabicSimplified ? 'font-semibold text-[#1E2340]' : 'text-[#1E2340]'}>({t.translit})</span>
                      {level === 'debutant' && <span className="text-[#4A5275]">— {t.fr}</span>}
                    </span>
                  ))}
                </div>
              )}
              {showDeep && question.deep && (
                <div className="mt-3 rounded-xl border-2 border-[#1E2340]/20 bg-white">
                  <button
                    onClick={() => setDeepOpen((d) => !d)}
                    className="w-full flex items-center justify-between px-4 py-2.5 text-sm font-semibold text-[#A86F00]"
                    aria-expanded={deepOpen}
                  >
                    Pour aller plus loin
                    <ChevronDown size={16} className={`transition-transform ${deepOpen ? 'rotate-180' : ''}`} aria-hidden />
                  </button>
                  {deepOpen && (
                    <p className="px-4 pb-3 text-sm text-[#1E2340] leading-relaxed">{question.deep}</p>
                  )}
                </div>
              )}
              <button
                onClick={() => finish(selected === -1)}
                className="mt-4 w-full jeu-btn bg-[#FFD200] text-[#1E2340] py-3 min-h-[48px]  transition-colors"
              >
                Continuer
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
