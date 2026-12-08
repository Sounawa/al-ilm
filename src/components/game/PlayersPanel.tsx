'use client';

import { useLayoutEffect, useRef } from 'react';

import { Crown } from './Crown';
import RankBadge from './RankBadge';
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
    hubAnchor?: boolean;
    title?: string | null;
    crown?: boolean;
    rank?: number;
  }[];
  categories: { category: string; name: string }[];
  categoryColors: Record<string, string>;
  currentPlayer: number;
  onRoll: () => void;
  onFinal: () => void;
  atHubReady: boolean;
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
  onRoll, onFinal, atHubReady, onUseCard, cardTitle, turnState, dice, hasAllParts, senior, winParts,
  mode, teamUnions, collective,
}: Props) {
  const cur = players[currentPlayer];
  // beaucoup de joueurs : cartes plus serrées pour que tout tienne à l'écran sans défiler
  const dense = players.length > 5;
  // le panneau EST le classement : 1er en haut, et chaque carte glisse à sa nouvelle place quand l'ordre change
  const order = players.map((pl, i) => ({ pl, i })).sort((a, b) => (a.pl.rank ?? a.i) - (b.pl.rank ?? b.i));
  const cardRefs = useRef(new Map<number, HTMLDivElement>());
  const lastTop = useRef(new Map<number, number>());
  const orderKey = order.map((o) => o.pl.id).join(',');
  useLayoutEffect(() => {
    const prev = lastTop.current;
    const next = new Map<number, number>();
    cardRefs.current.forEach((el, id) => {
      const top = el.offsetTop;
      next.set(id, top);
      const old = prev.get(id);
      if (old === undefined || old === top) return;
      el.animate(
        [{ transform: `translateY(${old - top}px)`, zIndex: 5 }, { transform: 'translateY(0)', zIndex: 5 }],
        { duration: 900, easing: 'cubic-bezier(.2,1.25,.35,1)' },
      );
    });
    lastTop.current = next;
  }, [orderKey]);
  return (
    <aside className={`w-full shrink-0 flex flex-col ${dense ? 'gap-1.5' : 'gap-3'}`}>
      {/* tour + actions */}
      <div className={`jeu-card ${dense ? 'px-3 py-2' : 'p-3'}`}>
        {!dense && <p className="text-xs font-black uppercase tracking-widest text-[#4A5275] mb-1">Tour de</p>}
        <p className="text-xl font-black mb-2 flex items-center gap-2 text-[#1E2340]"><span className="w-5 h-5 rounded-full border-[3px] border-[#1E2340]" style={{ background: cur?.color }} aria-hidden />{cur?.name}</p>

        {turnState === 'idle' && (
          <div className="grid gap-2">
            {atHubReady ? (
              <button
                onClick={onFinal}
                className={`jeu-btn bg-[#FFD200] text-[#1E2340] py-3 flex items-center justify-center gap-2 ${senior ? 'min-h-[64px] text-lg' : dense ? 'min-h-[40px] py-2' : 'min-h-[48px]'}`}
              >
                Question finale : les adversaires choisissent le thème
              </button>
            ) : (
              <button
                onClick={onRoll}
                className={`jeu-btn bg-[#FFD200] text-[#1E2340] py-3  transition-colors flex items-center justify-center gap-2 ${senior ? 'min-h-[64px] text-lg' : dense ? 'min-h-[40px] py-2' : 'min-h-[48px]'}`}
              >
                Lancer le dé {dice !== null && <span aria-hidden>· {dice}</span>}
              </button>
            )}
            {hasAllParts && !atHubReady && (
              <p className="text-xs text-[#2E8B57] bg-[#2F7B54]/10 border-2 border-[#3E9B6E]/40 rounded-lg px-3 py-2">
                Camembert complet — rejoignez le CENTRE au compte exact pour la question finale !
              </p>
            )}
          </div>
        )}
        {turnState !== 'idle' && (
          <p className="text-xs text-[#4A5275]">La partie se joue… passez l'appareil si nécessaire.</p>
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
      {order.map(({ pl, i }) => {
        const SymIcon = symbolIcon(pl.symbol).Icon;
        const team = mode === 'equipe' ? (pl.id % 2) : null;
        return (
          <div
            key={pl.id}
            ref={(el) => { if (el) cardRefs.current.set(pl.id, el); else cardRefs.current.delete(pl.id); }}
            className={`relative rounded-[18px] border-[3px] border-[#1E2340] px-3 ${dense ? 'py-1' : 'py-2.5'} transition-all ${pl.crown && i !== currentPlayer ? 'bg-[#FFF6D6] shadow-[0_0_0_3px_#FFC21A,0_4px_0_3px_#1E2340]' : ''} ${i === currentPlayer ? 'bg-[#FFF9EC] shadow-[0_0_0_4px_#FFD200,0_5px_0_4px_#1E2340]' : 'bg-white/85 shadow-[0_4px_0_#1E2340]'}`}
          >
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 rounded-full grid place-items-center shrink-0 border-[3px] border-[#1E2340]" style={{ background: pl.color }}>
                {pl.symbol && pl.symbol !== 'none'
                  ? <SymIcon size={12} color="#1E2340" strokeWidth={2.4} />
                  : <span className="text-[10px] font-black text-[#1E2340]">{pl.name.slice(0, 2).toUpperCase()}</span>}
              </span>
              <Camembert parts={pl.parts} color={pl.color} size={dense ? 34 : 40} pid={pl.id} label={`Camembert de ${pl.name} : ${Object.values(pl.parts).filter(Boolean).length} parts sur 6`} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-black text-[16px] flex items-center gap-1.5 text-[#1E2340] min-w-0">
                    <RankBadge crown={pl.crown} title={pl.title} />
                    <span className="truncate">{pl.name}</span>
                  </span>
                  <span className="text-xs font-extrabold text-[#4A5275] shrink-0">{pl.points} savoir</span>
                </div>
                <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                  {i === currentPlayer && <span className="text-[9px] font-black bg-[#FFD200] text-[#1E2340] rounded-full px-1.5 py-px border-2 border-[#1E2340]">SON TOUR</span>}
                  {pl.title && (
                    <span key={pl.title} className="text-[11px] font-black rounded-full px-2 py-px border-2 border-[#1E2340] animate-[wedge-pop_0.6s_cubic-bezier(.2,1.6,.4,1)]"
                      style={{ background: pl.crown ? '#FFC21A' : '#EFE6FF', color: pl.crown ? '#1E2340' : '#5B3B9C' }}>{pl.title}</span>
                  )}
                  {pl.level && !dense && (
                    <span className="text-[10px] rounded-full px-1.5 py-px border-2 border-[#1E2340]/20 text-[#4A5275]">
                      {LEVEL_META[pl.level]?.label ?? pl.level}
                    </span>
                  )}
                  {team !== null && (
                    <span className="text-[10px] font-bold rounded-full px-1.5 py-px border-2"
                      style={{ color: team === 0 ? '#FF5A5F' : '#00B8A9', borderColor: team === 0 ? '#FF5A5F' : '#00B8A9' }}>
                      {TEAM_NAMES[team]}
                    </span>
                  )}
                </div>
              </div>
            </div>
            {(pl.cards?.length ?? 0) > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5" aria-label={`Cartes gardées de ${pl.name}`}>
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
            {(pl.hubAnchor || pl.jokers.length > 0 || pl.duelsWon > 0) && (
              <div className="mt-1.5 flex gap-3 text-[11px] text-[#4A5275]">
                {pl.hubAnchor && <span className="font-bold text-[#2E8B57]" title="S'active toute seule si la question finale est ratée">⚓ Ancrage</span>}
                {pl.jokers.length > 0 && <span>Jokers : {pl.jokers.length}</span>}
                {pl.duelsWon > 0 && <span>Duels : {pl.duelsWon}</span>}
              </div>
            )}
          </div>
        );
      })}
    </aside>
  );
}
