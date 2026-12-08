// Couronne du 1er du classement (HTML et SVG).
export const CROWN_PATH = 'M -11 6 L -13 -7 L -6 -1 L 0 -10 L 6 -1 L 13 -7 L 11 6 Z';

export function CrownSvg({ scale = 1 }: { scale?: number }) {
  return (
    <g transform={`scale(${scale})`}>
      <path d={CROWN_PATH} fill="#FFC21A" stroke="#1E2340" strokeWidth={2} strokeLinejoin="round" />
      <rect x={-11} y={4} width={22} height={4} rx={1.5} fill="#E0A800" stroke="#1E2340" strokeWidth={1.6} />
      <circle cx={0} cy={-10} r={2} fill="#E8178A" stroke="#1E2340" strokeWidth={1} />
      <circle cx={-13} cy={-7} r={1.7} fill="#1E5FE6" stroke="#1E2340" strokeWidth={1} />
      <circle cx={13} cy={-7} r={1.7} fill="#1E5FE6" stroke="#1E2340" strokeWidth={1} />
    </g>
  );
}

export function Crown({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="-15 -14 30 25" aria-label="Couronne : 1er du classement" role="img">
      <CrownSvg />
    </svg>
  );
}
