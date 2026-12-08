// Ce qu'il y a sur une case (couleur du fromage + type), pour l'afficher pendant le choix de case :
// un pion posé dessus peut cacher le dessin du plateau.
import { HUB, nodeById } from './board';
import { CATEGORY_COLORS } from './types';

export type CellBadge = { color: string; icon: string; label: string };

const KIND: Record<string, { icon: string; label: string }> = {
  head: { icon: '🧀', label: 'fromage' },
  avantage: { icon: '★', label: 'avantage' },
  duel: { icon: '⚡', label: 'duel' },
  rollagain: { icon: '🎲', label: 'rejoue' },
  cell: { icon: '', label: 'question' },
};

export function cellBadge(id: number): CellBadge {
  if (id === HUB) return { color: '#FFD200', icon: '◎', label: 'centre' };
  const n = nodeById(id);
  if (!n) return { color: '#FFD200', icon: '', label: '' };
  const k = KIND[n.kind] ?? KIND.cell;
  return { color: CATEGORY_COLORS[n.cat] ?? '#FFD200', icon: k.icon, label: k.label };
}
