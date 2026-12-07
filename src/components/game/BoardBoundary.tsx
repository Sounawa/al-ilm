'use client';

// Filet de sécurité autour du plateau : si la vue (surtout la 3D) plante, on ne perd
// JAMAIS la partie — on prévient le jeu, qui repasse en 2D, au lieu d'un écran d'erreur.
import { Component, ReactNode } from 'react';

interface Props { children: ReactNode; onError: () => void }
interface State { failed: boolean }

export default class BoardBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(err: unknown) {
    console.error('[Al-Ilm] plateau en erreur, bascule en 2D', err);
    this.props.onError();
  }

  render() {
    if (this.state.failed) {
      return <div className="w-full h-[420px] grid place-items-center text-sm text-[#4A5275]">Retour en 2D…</div>;
    }
    return this.props.children;
  }
}
