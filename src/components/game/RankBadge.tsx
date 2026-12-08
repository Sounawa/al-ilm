// Insigne de classement à côté du prénom : couronne (1er), 🥈, 🥉, 🪦 (dernier).
import { Crown } from './Crown';
import { rankEmoji } from './ranking';

export default function RankBadge({ crown, title, size = 20 }: { crown?: boolean; title?: string | null; size?: number }) {
  if (crown) return <span className="inline-grid place-items-center animate-[crown-pop_0.7s_cubic-bezier(.2,1.6,.4,1)]" title="1er du classement"><Crown size={size + 2} /></span>;
  const e = rankEmoji(title);
  if (!e) return null;
  return <span key={e} className="inline-block leading-none animate-[crown-pop_0.7s_cubic-bezier(.2,1.6,.4,1)]" style={{ fontSize: size * 0.95 }} aria-hidden>{e}</span>;
}
