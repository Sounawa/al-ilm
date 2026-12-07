'use client';

import { symbolIcon } from './symbols';
import { Camembert } from './Animations';
import { LEVEL_META, Level, TEAM_NAMES } from './types';
import { GameMode } from './types';

interface Props {
  players: {
    id: number;
    name: string;
    color: string;
    symbol?: string;
    level?: Level;
    parts: Record<string, boolean>;
    jokers: { kind: string }[];
    points: number;
    duelsWon: number;
    cards?: string[];
  }[];
  categories: { category: string; name: string }[];
  categoryColors: Record<string, string>;
  currentPlayer: number;
  onRoll: () => void;
  onUseCard: (cardId: string) => void;
  cardTitle: (cardId: string) => string;
  turnState: 'idle' | 'rolling' | 'moving' | 'resolving';
  dice: number | null;
  hasAllParts: boolean;
  senior: boolean;
  winParts: number;
  mode: GameMode;
  teamUnions: Record<number, number> | null;
  collective: { parts: Record<string, boolean> } | null;
}

export default function PlayersPanel({
  players, categories, categoryColors, currentPlayer,
  onRoll, onUseCard, cardTitle, turnState, dice, hasAllParts, senior, winParts,
  mode, teamUnions, collective,
}: Props) {
  const cur = players[currentPlayer];
  return (
    <aside className="w-full lg:w-[320px] shrink-0 flex flex-col gap-4">
      {/* tour + actions */}
      <div className="jeu-card p-4">
        <p className="text-xs font-black uppercase tracking-widest text-[#4A5275] mb-1">Tour de</p>
        <p className="text-2xl font-black mb-3 flex items-center gap-2 text-[#1E2340]"><span className="w-5 h-5 rounded-full border-[3px] border-[#1E2340]" style={{ background: cur?.color }} aria-hidden />{cur?.name}</p>

        {turnState === 'idle' && (
          <div className="grid gap-2">
            <button
              onClick={onRoll}
              className={`jeu-btn bg-[#FFD200] text-[#1E2340] py-3  transition-colors flex items-center justify-center gap-2 ${senior ? 'min-h-[64px] text-lg' : 'min-h-[48px]'}`}
            >
              Lancer le dé {dice !== null && <span aria-hidden>· {dice}</span>}
            </button>
            {hasAllParts && (
              <p className="text-xs text-[#2E8B57] bg-[#2F7B54]/10 border-2 border-[#3E9B6E]/40 rounded-lg px-3 py-2">
                Camembert complet — rejoignez le CENTRE au compte exact pour la question finale !
              </p>
            )}
          </div>
        )}
        {turnState !== 'idle' && (
          <p className="text-sm text-[#4A5275] py-2">La partie se joue… passez l'appareil si nécessaire.</p>
        )}

        {dice !== null && turnState === 'idle' && (
          <p className="text-xs text-[#4A5275] mt-2">Dernier dé : {dice}</p>
        )}
      </div>

      {/* coopératif : progression collective */}
      {collective && (
        <div className="rounded-2xl border-2 border-[#4A7C6F] bg-[#FFF9EC] p-4">
          <p className="text-xs uppercase tracking-widest text-[#2E7D5B] mb-2">Parts collectives · {Object.values(collective.parts).filter(Boolean).length}/6</p>
          <div className="flex items-center gap-3" aria-label="Parts collectives">
            <Camembert parts={collective.parts} color="#4A7C6F" size={56} pid={-2} label="Camembert collectif" />
            <span className="text-[11px] text-[#2E7D5B]">{categories.filter((c) => collective.parts[c.category]).map((c) => c.name).join(' · ') || 'Aucune part pour l’instant'}</span>
          </div>
          <p className="text-[11px] text-[#6B7394] mt-2">Une bonne réponse d'un joueur rapporte la part à TOUTE l'équipe. Les 6 parts réunies, retour au centre : tout le monde gagne.</p>
        </div>
      )}

      {/* équipes : tableau de bord des 2 équipes */}
      {teamUnions && (
        <div className="jeu-card p-4">
          <p className="text-xs uppercase tracking-widest text-[#4A5275] mb-2">Tableau des équipes · {winParts} parts</p>
          <div className="grid grid-cols-2 gap-2">
            {[0, 1].map((t) => (
              <div key={t} className="rounded-xl border-2 p-2.5 text-center"
                style={{ borderColor: t === 0 ? '#FF5A5F' : '#00B8A9' }}>
                <p className="text-xs font-bold" style={{ color: t === 0 ? '#FF5A5F' : '#00B8A9' }}>{TEAM_NAMES[t]}</p>
                <p className="text-xl font-black">{teamUnions[t]}/{winParts}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* joueurs */}
      {players.map((pl, i) => {
        const SymIcon = symbolIcon(pl.symbol).Icon;
        const team = mode === 'equipe' ? (pl.id % 2) : null;
        return (
          <div
            key={pl.id}
            className={`rounded-[22px] border-[3px] border-[#1E2340] p-4 transition-all ${i === currentPlayer ? 'bg-[#FFF9EC] shadow-[0_0_0_4px_#FFD200,0_6px_0_4px_#1E2340] -translate-y-0.5' : 'bg-white/85 shadow-[0_4px_0_#1E2340]'}`}
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-black text-[17px] flex items-center gap-2 text-[#1E2340]">
                <span className="w-4 h-4 rounded-full inline-block shrink-0 border-2 border-[#1E2340]" style={{ background: pl.color }} aria-hidden />
                {pl.name}
                {i === currentPlayer && <span className="text-[10px] font-black bg-[#FFD200] text-[#1E2340] rounded-full px-2 py-0.5 border-2 border-[#1E2340]">SON TOUR</span>}
                {pl.level && (
                  <span className="text-[10px] rounded-full px-1.5 py-0.5 border-2 border-[#1E2340]/20 text-[#4A5275]">
                    {LEVEL_META[pl.level]?.label ?? pl.level}
                  </span>
                )}
                {team !== null && (
                  <span className="text-[10px] font-bold rounded-full px-1.5 py-0.5 border-2"
                    style={{ color: team === 0 ? '#FF5A5F' : '#00B8A9', borderColor: team === 0 ? '#FF5A5F' : '#00B8A9' }}>
                    {TEAM_NAMES[team]}
                  </span>
                )}
              </span>
              <span className="text-sm font-extrabold text-[#4A5275] shrink-0">{pl.points} savoir</span>
            </div>
            <div className="flex items-center gap-2 mb-2">
              <span className="w-9 h-9 rounded-full grid place-items-center shrink-0 border-[3px] border-[#1E2340]" style={{ background: pl.color }}>
                {pl.symbol && pl.symbol !== 'none'
                  ? <SymIcon size={13} color="#1E2340" strokeWidth={2.4} />
                  : <span className="text-[10px] font-black text-[#1E2340]">{pl.name.slice(0, 2).toUpperCase()}</span>}
              </span>
              <Camembert parts={pl.parts} color={pl.color} size={44} pid={pl.id} label={`Camembert de ${pl.name} : ${Object.values(pl.parts).filter(Boolean).length} parts sur 6`} />
              <div className="flex flex-wrap gap-1" aria-hidden>
                {categories.filter((c) => pl.parts[c.category]).map((c) => (
                  <span key={c.category} className="text-[10px] font-extrabold text-white rounded-full px-2 py-0.5 border-2 border-[#1E2340]" style={{ background: categoryColors[c.category] }}>{c.name}</span>
                ))}
              </div>
            </div>
            {(pl.cards?.length ?? 0) > 0 && (
              <div className="mt-1 mb-1 flex flex-wrap gap-1.5" aria-label={`Cartes gardées de ${pl.name}`}>
                {pl.cards!.map((cid, k) => {
                  const usable = i === currentPlayer && turnState === 'idle';
                  return (
                    <button key={cid + k} onClick={() => usable && onUseCard(cid)} disabled={!usable}
                      title={usable ? 'Jouer cette carte maintenant' : 'Utilisable à votre tour, avant de lancer le dé'}
                      className={`rounded-lg border-2 px-2 py-1 text-[11px] font-bold transition-transform ${usable ? 'border-[#1E2340] bg-[#5DBB46] text-white shadow-[0_3px_0_#1E2340] hover:scale-105 animate-pulse' : 'border-[#1E2340]/25 bg-white text-[#4A5275]'}`}>
                      🃏 {cardTitle(cid)}
                    </button>
                  );
                })}
              </div>
            )}
            <div className="mt-1 flex gap-3 text-xs text-[#4A5275]">
              <span>Jokers : {pl.jokers.length}</span>
              <span>Duels : {pl.duelsWon}</span>
              {mode !== 'cooperatif' && <span>Parts : {Object.values(pl.parts).filter(Boolean).length}/{winParts}</span>}
            </div>
          </div>
        );
      })}
    </aside>
  );
}
