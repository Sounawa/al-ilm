'use client';

// ⓘ Niveaux — fenêtre d'information « que va-t-on me demander à ce niveau ? » (retour ami).
// Pour CHAQUE thème, montre la question la plus difficile du niveau : le joueur qui ne
// connaît pas son niveau peut juger avant de choisir (Confirmé plutôt qu'Intermédiaire, etc.).
// La bonne réponse reste masquée par défaut pour ne pas se spoiler.
import { useMemo, useState } from 'react';
import { ChevronDown, Clock, X } from 'lucide-react';
import { bank, CAT_KEYS } from './board';
import { CATEGORY_COLORS, headerTextOn, LEVEL_META, Level, Question } from './types';

const LEVELS: Level[] = ['debutant', 'intermediaire', 'confirme', 'expert'];

const LEVEL_BLURB: Record<Level, string> = {
  debutant: 'Bases et repères essentiels : les cinq piliers, les grandes figures, les sourates que tout le monde connaît, le vocabulaire de tous les jours. Quatre options, question directe — on apprend en jouant.',
  intermediaire: 'La pratique courante et ses détails : ablutions et prière pas à pas, vie du Prophète ﷺ événement par événement, sens des sourates, compagnons et grandes dates. Question précise, réponses rapprochées.',
  confirme: 'On entre dans le fiqh malikite (Risāla d\u2019Ibn Abī Zayd, Murshid al-Muʿīn d\u2019Ibn ʿĀshir) et les sciences religieuses : terminologie, références, cas concrets. Pour qui pratique et veut approfondir.',
  expert: 'Le plus corsé : Mukhtaṣar de Khalīl, usūl, sciences du hadīth, successions, récitations, finesses historiques et doctrinales. Sources nominatives, distracteurs savants — réservé aux amoureux du minhāj.',
};

// score de difficulté interne : « pour aller plus loin », termes arabes, longueur des textes
function hardestOf(pool: Question[]): Question | null {
  if (pool.length === 0) return null;
  const score = (q: Question) =>
    (q.deep ? 3 : 0) + (q.terms?.length ?? 0) * 1.5 + q.explanation.length / 45 + q.question.length / 45;
  return pool.reduce((best, q) => (score(q) > score(best) ? q : best), pool[0]);
}

const PREFIX: Record<string, string> = {
  coran: 'COR-', sira: 'SIR-', piliers: 'PIL-', histoire: 'HIS-', compagnons: 'COM-', croyance: 'CRO-',
};

export default function LevelInfoModal({ initialLevel, onClose }: { initialLevel: Level; onClose: () => void }) {
  const [lv, setLv] = useState<Level>(initialLevel);
  const [openCat, setOpenCat] = useState<string | null>(null); // thème dont la réponse est révélée

  const hardest = useMemo(() => {
    const map: Record<string, Question | null> = {};
    for (const c of CAT_KEYS) {
      const prefix = PREFIX[c] ?? '';
      map[c] = hardestOf(bank.questions.filter((q) => q.id.startsWith(prefix) && q.level === lv));
    }
    return map;
  }, [lv]);

  const meta = LEVEL_META[lv];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1E2340]/70 backdrop-blur-[2px] jeu p-3 md:p-6" role="dialog" aria-modal="true" aria-label="Informations sur les niveaux de difficulté">
      <div className="jeu-panel w-full max-w-xl max-h-[88vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#1E2340]/20 sticky top-0 bg-[#FFF9EC] z-10">
          <p className="font-bold text-[#A86F00]">Que va-t-on me demander à ce niveau ?</p>
          <button onClick={onClose} aria-label="Fermer" className="rounded-lg border-2 border-[#1E2340]/20 p-2 text-[#4A5275] hover:border-[#1E2340]">
            <X size={16} aria-hidden />
          </button>
        </div>

        <div className="p-5">
          {/* onglets : comparer les 4 niveaux */}
          <div className="flex flex-wrap gap-1.5 mb-4">
            {LEVELS.map((l) => (
              <button key={l} onClick={() => { setLv(l); setOpenCat(null); }} aria-pressed={lv === l}
                className={`rounded-lg border-2 px-3 py-1.5 text-sm min-h-[36px] ${lv === l ? 'border-[#1E2340] bg-[#FFD200] text-[#1E2340] font-black shadow-[0_3px_0_#1E2340]' : 'border-[#1E2340]/25 bg-white text-[#4A5275]'}`}>
                {LEVEL_META[l].label}
              </button>
            ))}
          </div>

          <p className="text-sm text-[#1E2340] leading-relaxed">{LEVEL_BLURB[lv]}</p>
          <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-[#4A5275]">
            <Clock size={13} aria-hidden /> Chrono {meta.timer} s — {meta.desc}
          </p>
          <p className="mt-2 text-xs text-[#6B7394] leading-relaxed">
            Voici la question la plus difficile de CHAQUE thème à ce niveau : jugez par vous-même avant de choisir.
            Si Adulte vous paraît facile après lecture, montez d’un cran — le jeu doit rester pimenté.
            La bonne réponse est masquée : touchez « Voir la réponse » pour vérifier.
          </p>

          <div className="mt-4 grid gap-2.5">
            {CAT_KEYS.map((c) => {
              const q = hardest[c];
              const catMeta = bank.categories.find((x) => x.category === c);
              return (
                <div key={c} className="rounded-xl border-2 border-[#1E2340]/20 bg-white overflow-hidden">
                  <div className="px-3.5 py-2 flex items-center gap-2" style={{ background: CATEGORY_COLORS[c] }}>
                    <span className="text-xs font-bold" style={{ color: headerTextOn(CATEGORY_COLORS[c]) }}>{catMeta?.name ?? c}</span>
                    <span className="text-[10px] ml-auto" style={{ color: headerTextOn(CATEGORY_COLORS[c]) }}>la plus difficile · {meta.label}</span>
                  </div>
                  <div className="px-3.5 py-2.5">
                    {q ? (
                      <>
                        <p className="text-sm text-[#1E2340] leading-relaxed">{q.question}</p>
                        {openCat === c ? (
                          <div className="mt-2 rounded-lg bg-white border-2 border-[#1E2340]/20 px-3 py-2">
                            <p className="text-sm text-[#2F7B54] font-semibold">Réponse : {q.options[q.answer]}</p>
                            <p className="text-xs text-[#1E2340] mt-1">{q.explanation}</p>
                            <button onClick={() => setOpenCat(null)} className="mt-1.5 text-xs text-[#4A5275] underline">
                              Masquer la réponse
                            </button>
                          </div>
                        ) : (
                          <button onClick={() => setOpenCat(c)} className="mt-2 inline-flex items-center gap-1 text-xs text-[#A86F00] underline">
                            <ChevronDown size={13} aria-hidden /> Voir la réponse
                          </button>
                        )}
                      </>
                    ) : (
                      <p className="text-sm text-[#6B7394]">Aucune question à ce niveau pour ce thème (le jeu piochera au niveau voisin).</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <button onClick={onClose} className="mt-5 w-full jeu-btn bg-[#FFD200] text-[#1E2340] py-3 min-h-[48px]">
            J’ai compris — choisir mon niveau
          </button>
        </div>
      </div>
    </div>
  );
}
