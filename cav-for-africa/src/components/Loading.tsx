/** Attesa del 3D: la pianta dell'atrio si disegna mentre si caricano le fotografie. */
export default function Loading({ progress }: { progress?: number }) {
  return (
    <div className="loading" role="status">
      <svg viewBox="-27 -10 54 25" aria-hidden>
        <path pathLength={1} d="M-3.8 13V2.6H-26V-2.6H-3.8V-8.2H3.8V-2.6H26V2.6H3.8V13H1.5M-1.5 13H-3.8" />
        <rect className="loading-stall" x="-3.8" y="3" width="2.2" height="8.2" />
      </svg>
      <p>Allestiamo la bancarella</p>
      <i style={progress === undefined ? undefined : { transform: `scaleX(${Math.max(0.04, progress / 100)})` }} data-idle={progress === undefined} />
    </div>
  );
}
