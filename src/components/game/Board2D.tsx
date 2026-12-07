'use client';

// Plateau 2D façon Trivial Pursuit : le dessin vient de boardArt.ts (même source que la 3D).
// Par-dessus : les cases atteignables en surbrillance (on touche directement la case voulue,
// le chemin s'affiche au survol) et les pions-camemberts dont les parts se remplissent.
import { useMemo, useState } from 'react';
import {
  BOARD_CENTER, BOARD_SIZE, HUB, HUB_RADIUS, SECTOR_CATS, annularSector, cellPath, nodeById, pawnPos, polar,
} from './board';
import { boardSvgString } from './boardArt';
import { CATEGORY_COLORS, Player } from './types';
import { symbolIcon } from './symbols';

const BOARD_SVG = boardSvgString();
const INK = '#1E2340';

export interface PickTarget { id: number; path: number[] }

interface Props {
  players: Player[];
  currentPlayer: number;
  view2d?: boolean;
  reducedMotion?: boolean;
  /** Cases proposées après le lancer : on clique directement sur la case d'arrivée. */
  targets?: PickTarget[] | null;
  onPick?: (id: number) => void;
}

function centerOf(id: number): { x: number; y: number } {
  if (id === HUB) return { x: BOARD_CENTER, y: BOARD_CENTER };
  const n = nodeById(id)!;
  return polar(BOARD_CENTER, BOARD_CENTER, n.radius, n.angle);
}

export default function Board2D({ players, currentPlayer, reducedMotion, targets, onPick }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const transition = reducedMotion ? 'none' : 'transform 380ms cubic-bezier(.3,.8,.4,1)';
  const cur = players[currentPlayer];
  const hoverPath = useMemo(() => {
    if (!targets || hover === null) return null;
    const t = targets.find((x) => x.id === hover);
    if (!t || !cur) return null;
    return [cur.position, ...t.path].map(centerOf);
  }, [targets, hover, cur]);

  return (
    <svg
      viewBox={`0 0 ${BOARD_SIZE} ${BOARD_SIZE}`}
      className="w-full max-w-[600px] mx-auto select-none rounded-[24px] border-4 border-[#1E2340] shadow-[0_6px_0_#1E2340]"
      role="img"
      aria-label="Plateau Al-'Ilm façon Trivial Pursuit : 6 rayons de 3 cases, anneau de 24 cases dont 6 cases fromage, 3 cases duel, 3 cases rejoue et 6 cases avantage"
    >
      <defs>
        <filter id="pawnShadow" x="-60%" y="-60%" width="220%" height="220%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2" floodColor="#0B1220" floodOpacity="0.5" />
        </filter>
        <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="4" result="b" />
          <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>

      <g dangerouslySetInnerHTML={{ __html: BOARD_SVG }} />

      {/* ── choix de la case d'arrivée : le plateau s'assombrit, les cases possibles brillent ── */}
      {targets && targets.length > 0 && (
        <g>
          <rect x={0} y={0} width={BOARD_SIZE} height={BOARD_SIZE} rx={20} fill="#0B1220" opacity={0.42} pointerEvents="none" />
          {hoverPath && (
            <g pointerEvents="none">
              <polyline points={hoverPath.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#FFD200"
                strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="2 9" />
              {hoverPath.slice(1, -1).map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={6} fill="#FFD200" stroke={INK} strokeWidth={1.5} />)}
            </g>
          )}
          {targets.map((t) => {
            const node = nodeById(t.id);
            const d = node ? cellPath(node, 1) : '';
            const c = centerOf(t.id);
            const isHover = hover === t.id;
            return (
              <g key={t.id} style={{ cursor: 'pointer' }}
                onClick={() => onPick?.(t.id)}
                onMouseEnter={() => setHover(t.id)} onMouseLeave={() => setHover((h) => (h === t.id ? null : h))}
                role="button" aria-label={`Aller sur cette case (${t.path.length} pas)`}>
                {node ? (
                  <>
                    <path d={d} fill="#FFFFFF" fillOpacity={isHover ? 0.35 : 0.12} stroke="#FFD200" strokeWidth={isHover ? 6 : 4.5}
                      filter="url(#glow)" className={reducedMotion ? '' : 'animate-[pick-pulse_1.1s_ease-in-out_infinite]'} />
                  </>
                ) : (
                  <circle cx={BOARD_CENTER} cy={BOARD_CENTER} r={HUB_RADIUS} fill="#FFFFFF" fillOpacity={0.15} stroke="#FFD200" strokeWidth={5} filter="url(#glow)"
                    className={reducedMotion ? '' : 'animate-[pick-pulse_1.1s_ease-in-out_infinite]'} />
                )}
                <g style={{ transform: `translate(${c.x}px, ${c.y - 4}px)` }}>
                  <g className={reducedMotion ? '' : 'animate-[pick-bob_0.9s_ease-in-out_infinite]'}>
                    <circle r={13} fill="#FFD200" stroke={INK} strokeWidth={2.2} />
                    <path d="M -5 -3 L 0 4 L 5 -3" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
                  </g>
                </g>
              </g>
            );
          })}
        </g>
      )}

      {/* ── pions-camemberts : 6 cases vides qui se remplissent ── */}
      {players.map((pl) => {
        const sameCell = players.filter((o) => o.position === pl.position);
        const rank = sameCell.findIndex((o) => o.id === pl.id);
        const n = sameCell.length;
        const pos = pawnPos(pl.position, rank, n);
        const r = n > 2 ? 15 : 18;
        const sym = symbolIcon(pl.symbol);
        const hasSym = !!pl.symbol && pl.symbol !== 'none';
        const isCur = cur?.id === pl.id;
        return (
          <g key={pl.id} style={{ transform: `translate(${pos.x}px, ${pos.y}px)`, transition }} pointerEvents="none">
            {isCur && !reducedMotion && (
              <circle r={r + 6} fill="none" stroke="#FFD200" strokeWidth={3}>
                <animate attributeName="r" values={`${r + 4};${r + 9};${r + 4}`} dur="1.6s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.95;0.2;0.95" dur="1.6s" repeatCount="indefinite" />
              </circle>
            )}
            <g filter="url(#pawnShadow)">
              <circle r={r} fill={pl.color} stroke={INK} strokeWidth={2} />
              <circle r={r * 0.82} fill="#141C30" stroke={INK} strokeWidth={0.8} />
              {SECTOR_CATS.map((c, s) => {
                const d = annularSector(0, 0, r * 0.12, r * 0.78, s * 60 + 4, s * 60 + 56);
                return pl.parts[c] ? (
                  <path key={c} d={d} fill={CATEGORY_COLORS[c]} stroke="#FFFFFF" strokeWidth={0.9} strokeLinejoin="round"
                    className={reducedMotion ? '' : 'animate-[wedge-pop_0.7s_cubic-bezier(.2,1.6,.4,1)]'}
                    style={{ transformBox: 'fill-box', transformOrigin: 'center' }} />
                ) : (
                  <path key={c} d={d} fill="none" stroke="#3A4766" strokeWidth={0.8} />
                );
              })}
              <circle r={r * 0.3} fill="#FFFFFF" stroke={INK} strokeWidth={1} />
              {hasSym ? (
                <g transform={`translate(${-r * 0.22}, ${-r * 0.22})`}>
                  <sym.Icon size={r * 0.44} color={INK} strokeWidth={2.6} />
                </g>
              ) : (
                <text y={r * 0.11} textAnchor="middle" fontSize={r * 0.3} fontWeight={900} fill={INK}>
                  {pl.name.slice(0, 2).toUpperCase()}
                </text>
              )}
            </g>
          </g>
        );
      })}
    </svg>
  );
}
