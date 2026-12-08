// Classement en direct et surnoms (règle de Yassin, 08/12/2026).
// Ordre : d'abord le nombre de fromages, puis le nombre de bonnes réponses (« savoir »).
// Surnoms du 1er au 8e ; le dernier est toujours « Clochard », quel que soit le nombre de joueurs.
import { Player } from './types';

export const RANK_TITLES = ['Outsider', 'Dauphin', 'Trouble-fête', 'Bof', 'Survivant', 'Échauffement', 'Touriste', 'Clochard'];
const LAST_TITLE = 'Clochard';

type Scored = Pick<Player, 'id' | 'parts' | 'points'>;
const wedges = (p: Scored) => Object.values(p.parts).filter(Boolean).length;
const score = (p: Scored) => wedges(p) * 1000 + p.points;

export interface Standing { id: number; rank: number; title: string | null }

/** Classement STRICT : jamais deux joueurs à la même place.
 *  1) le plus de fromages ; 2) à fromages égaux, le plus de savoir ;
 *  3) à égalité parfaite, celui qui a atteint ce score EN PREMIER passe devant (`since` : ordre d'arrivée).
 *  Tant que personne n'a ni fromage ni savoir : pas encore de surnom ni de couronne. */
export function standings(players: Scored[], since: Map<number, number> = new Map()): Standing[] {
  const at = (p: Scored) => since.get(p.id) ?? 0;
  const sorted = [...players].sort((a, b) => score(b) - score(a) || at(a) - at(b) || a.id - b.id);
  const n = sorted.length;
  const started = sorted.some((p) => score(p) > 0);
  return sorted.map((p, i) => ({
    id: p.id,
    rank: i,
    title: !started || n < 2 ? null : i === n - 1 ? LAST_TITLE : RANK_TITLES[Math.min(i, RANK_TITLES.length - 2)],
  }));
}

/** Retient le moment où chaque joueur a atteint son score actuel (pour départager les égalités). */
export function trackSince(players: Scored[], memo: Map<number, { score: number; at: number }>, counter: { n: number }): Map<number, number> {
  for (const p of players) {
    const m = memo.get(p.id);
    if (!m || m.score !== score(p)) memo.set(p.id, { score: score(p), at: ++counter.n });
  }
  return new Map([...memo.entries()].map(([id, m]) => [id, m.at]));
}

/** Insigne à côté du PRÉNOM : 🥈 2e (Dauphin), 🥉 3e (Trouble-fête), 🪦 dernier (Clochard).
 *  Le 1er a la couronne ; les autres n'ont rien. */
const RANK_EMOJI: Record<string, string> = { Dauphin: '🥈', 'Trouble-fête': '🥉', Clochard: '🪦' };
export const rankEmoji = (title: string | null | undefined) => (title ? RANK_EMOJI[title] ?? null : null);
