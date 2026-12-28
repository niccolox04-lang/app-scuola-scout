import { useMemo } from 'react';
import * as THREE from 'three';
import { boardRegion, BOARDS, ratio } from './layout';
import { Dot, Label, useItemTexture, usePointerHandlers, type ItemEvents } from './Item';

function Region({ boardId, id, onPick, showDot, selected }: ItemEvents & { boardId: string; id: string }) {
  const r = boardRegion(boardId, id);
  const { hover, handlers } = usePointerHandlers(id, onPick);
  const frame = useMemo(() => new THREE.EdgesGeometry(new THREE.PlaneGeometry(r.w, r.d)), [r.w, r.d]);
  const active = hover || selected;
  return (
    <group position={r.pos}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} {...handlers}>
        <planeGeometry args={[r.w, r.d]} />
        <meshBasicMaterial color="#ffc766" transparent opacity={active ? 0.16 : 0} depthWrite={false} toneMapped={false} />
      </mesh>
      {active && (
        <lineSegments geometry={frame} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} raycast={() => null}>
          <lineBasicMaterial color="#c4611f" />
        </lineSegments>
      )}
      {showDot && !active && <Dot position={[0, 0.02, 0]} phase={r.w * 20} />}
      {hover && !selected && <Label id={id} position={[0, 0.12, -r.d / 2]} />}
    </group>
  );
}

export default function Board({
  board,
  onPick,
  showDot,
  selected,
}: {
  board: (typeof BOARDS)[number];
  onPick: (id: string) => void;
  showDot: boolean;
  selected: string | null;
}) {
  const texture = useItemTexture(board.id);
  const d = board.w * ratio(board.id);
  return (
    <group>
      {/* il pannello ha il suo spessore */}
      <mesh position={[board.pos[0], board.pos[1] - 0.004, board.pos[2]]} castShadow receiveShadow raycast={() => null}>
        <boxGeometry args={[board.w + 0.03, 0.006, d + 0.03]} />
        <meshStandardMaterial color="#cfc8ba" roughness={0.6} />
      </mesh>
      <mesh position={board.pos} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <planeGeometry args={[board.w, d]} />
        <meshBasicMaterial map={texture} toneMapped={false} />
      </mesh>
      {board.items.map((id) => (
        <Region key={id} boardId={board.id} id={id} onPick={onPick} showDot={showDot} selected={selected === id} />
      ))}
    </group>
  );
}
