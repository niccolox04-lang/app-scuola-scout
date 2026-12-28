import { useEffect, useRef } from 'react';
import { CORRIDOR as C, ENTRY as E, STAIRS as S, STALL } from '../three/floorplan';
import { walker, walkTo } from '../three/walker';

/** Contorno dell'atrio: croce greca con ingresso a sud (in basso) e scale a nord. */
const OUTLINE = [
  `M${E.xw} ${E.zs}`,
  `V${C.zs}H${C.xw}V${C.zn}H${S.xw}V${S.zn}H${S.xe}V${C.zn}H${C.xe}V${C.zs}H${E.xe}V${E.zs}`,
  `H${E.door / 2}M${-E.door / 2} ${E.zs}H${E.xw}`,
].join('');

/** Mappa in tempo reale: mostra dove si è e dove si guarda; toccandola ci si sposta. */
export default function Minimap() {
  const you = useRef<SVGGElement>(null);
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    let frame = 0;
    const draw = () => {
      const deg = (-walker.h * 180) / Math.PI;
      you.current?.setAttribute('transform', `translate(${walker.x.toFixed(2)} ${walker.z.toFixed(2)}) rotate(${deg.toFixed(1)})`);
      frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, []);

  const go = (e: React.MouseEvent) => {
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse());
    walkTo(point.x, point.y);
  };

  return (
    <div className="minimap">
      <svg ref={svg} viewBox="-27 -10.6 54 26" onClick={go} role="img" aria-label="Pianta dell'atrio: ingresso in basso, scale in alto, corridoi ai lati, bancarella a sinistra">
        <path className="mm-hall" d={OUTLINE} />
        <g className="mm-stairs">
          {[-7.3, -6.4, -5.5, -4.6, -3.7].map((z) => (
            <path key={z} d={`M${S.xw + 0.5} ${z}H${S.xe - 0.5}`} />
          ))}
        </g>
        <rect className="mm-stall" x={E.xw} y={STALL.z - 4.8} width={2.5} height={8.6} rx={0.3} />
        <g ref={you}>
          <path className="mm-view" d="M0 0L-3.2 -5.4A6.3 6.3 0 0 1 3.2 -5.4Z" />
          <circle className="mm-you" r={1} />
        </g>
      </svg>
      <span>N ↑</span>
    </div>
  );
}
