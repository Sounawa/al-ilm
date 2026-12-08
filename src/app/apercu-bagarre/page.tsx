'use client';
// Page d'aperçu (pas dans le jeu) : rejoue l'animation de vol de fromage.
import { useCallback, useState } from 'react';
import { StealFight } from '@/components/game/Animations';

export default function ApercuBagarre() {
  const [k, setK] = useState(1);
  const [on, setOn] = useState(true);
  const done = useCallback(() => { if (!location.search.includes('fige')) setOn(false); }, []);
  return (
    <main className="min-h-screen bg-[#F4EBD9] flex flex-col items-center justify-end pb-10 jeu">
      {on && <StealFight key={k} thiefName="Karim" victimName="Sara" thiefColor="#FF5A5F" victimColor="#4C6FFF"
        cat="coran" catName="Coran" onDone={done}
        thiefParts={{ sira: true, piliers: true }} victimParts={{ coran: true, histoire: true, croyance: true }} />}
      <button className="jeu-card px-6 py-3 font-black text-lg" onClick={() => { setK((x) => x + 1); setOn(true); }}>
        Rejouer l’animation
      </button>
    </main>
  );
}
