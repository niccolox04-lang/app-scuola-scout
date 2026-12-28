// Marchio originale di CAV-FC: scudo con le tre bande. Non è lo stemma ufficiale della scuola.
export function Crest({ size = 44 }: { size?: number }) {
  return (
    <svg className="br-crest" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path d="M24 2 43 9v16c0 11-8 18-19 21C13 43 5 36 5 25V9z" fill="#c91f32" />
      <path d="M14 42 34 6l6 2.200L19 44.500zM5 33 20 6.700 26 4.500 8 37z" fill="#f5f6f8" opacity="0.14" />
      <path d="M31 17.500c-1.700-2.100-4-3.200-6.800-3.200-5.100 0-8.700 3.900-8.700 9.700s3.600 9.700 8.700 9.700c2.800 0 5.100-1.100 6.800-3.200"
        fill="none" stroke="#f5f6f8" strokeWidth="4.600" />
    </svg>
  );
}

export function Brand({ size = 44 }: { size?: number }) {
  return (
    <div className="br">
      <Crest size={size} />
      <div>
        <span className="br-name">CAV<em>-FC</em></span>
        <span className="br-sub">Liceo Classico Cavour</span>
      </div>
    </div>
  );
}
