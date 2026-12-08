'use client';
// Aperçu (pas dans le jeu) : les 16 issues d'un duel, à rejouer une par une.
import { useCallback, useEffect, useState } from 'react';
import { DUEL_SCENES, DuelScene, DuelSceneSpec } from '@/components/game/DuelScenes';

const SITUATIONS: Record<string, string> = {
  '1': 'Personne n’a le fromage',
  '2': 'Seul l’attaquant (Jess) l’a',
  '3': 'Seul le défenseur (Karim) l’a',
  '4': 'Les deux l’ont',
};
const res = (ok: boolean) => (ok ? 'juste' : 'faux');

export default function ApercuDuel() {
  const [cur, setCur] = useState<{ spec: DuelSceneSpec; key: number } | null>(null);
  const fige = typeof window !== 'undefined' && location.search.includes('fige');
  const done = useCallback(() => { if (!fige) setCur(null); }, [fige]);
  useEffect(() => {
    const c = new URLSearchParams(location.search).get('cas');
    const s = DUEL_SCENES.find((x) => x.id === c);
    if (s) setCur({ spec: s, key: 1 });
  }, []);
  return (
    <main className="min-h-screen bg-[#F4EBD9] p-6 jeu text-[#1E2340]">
      <h1 className="text-2xl font-black mb-1">Les 16 issues d’un duel</h1>
      <p className="mb-5 text-[#4A5275]">Jess attaque, Karim défend, le thème est le Coran. Touche un cas pour voir son animation.</p>
      <div className="grid gap-5 sm:grid-cols-2">
        {Object.entries(SITUATIONS).map(([n, label]) => (
          <section key={n}>
            <h2 className="font-black mb-2">{n}. {label}</h2>
            <div className="grid gap-2">
              {DUEL_SCENES.filter((s) => s.id[0] === n).map((s) => (
                <button key={s.id} onClick={() => setCur({ spec: s, key: Date.now() })}
                  className="jeu-card text-left px-4 py-3 hover:bg-[#FFF3B0]">
                  <span className="font-black">{s.id}</span> · Jess {res(s.aOk)}, Karim {res(s.dOk)}
                  {s.steal && ' 🥊'}
                  <span className="block text-sm text-[#4A5275]">{s.caption('Jess', 'Karim', 'Coran')}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      {cur && (
        <DuelScene key={cur.key} spec={cur.spec} cat="coran" catName="Coran"
          aName="Jess" dName="Karim" aColor="#FF5A5F" dColor="#00B8A9"
          aParts={{ sira: true, coran: cur.spec.aHas }} dParts={{ piliers: true, histoire: true, coran: cur.spec.dHas }}
          onDone={done} />
      )}
    </main>
  );
}
