// Symboles de pions : personnalisation avec des symboles simples
import {
  BookOpenText, Flame, Heart, Landmark, Mountain, MoonStar, Sparkles, Star,
} from 'lucide-react';

export interface TokenSymbol {
  id: string;
  label: string;
  Icon: React.ComponentType<{ size?: number | string; color?: string; strokeWidth?: number | string }>;
}

export const TOKEN_SYMBOLS: TokenSymbol[] = [
  { id: 'none', label: 'Lettres du nom', Icon: Sparkles }, // pastille avec initiales (par défaut)
  { id: 'star', label: 'Étoile', Icon: Star },
  { id: 'croissant', label: 'Croissant', Icon: MoonStar },
  { id: 'coeur', label: 'Cœur', Icon: Heart },
  { id: 'mosquee', label: 'Mosquée', Icon: Landmark },
  { id: 'livre', label: 'Livre', Icon: BookOpenText },
  { id: 'flamme', label: 'Flamme', Icon: Flame },
  { id: 'montagne', label: 'Montagne', Icon: Mountain },
];

export function symbolIcon(id?: string) {
  return TOKEN_SYMBOLS.find((s) => s.id === id) ?? TOKEN_SYMBOLS[0];
}
