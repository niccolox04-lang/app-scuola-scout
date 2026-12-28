// La bancarella, addossata alla parete sinistra dell'ingresso. Disposizione ricalcata dalle
// fotografie: tessuti a sinistra, scaffale con l'insegna al centro, borse, tavoli dei gioielli.
import { useMemo } from 'react';
import { useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { PRODUCT_BY_ID, type ZoneId } from '../data/products';
import { BeadsItem, CutoutItem } from './Item';
import Board from './Board';
import { BOARDS, J, PLACEMENTS, type Vec3 } from './layout';
import { seeded, shadowTexture, woodTexture } from './textures';
import { cutUrl, sceneUrl } from '../lib/assets';
import { STALL_POS, STALL_SCALE, STALL_YAW } from './views';

function Box({
  args,
  position,
  color,
  map,
  rotation,
  roughness = 0.65,
  metalness = 0,
}: {
  args: Vec3;
  position: Vec3;
  color?: string;
  map?: THREE.Texture;
  rotation?: Vec3;
  roughness?: number;
  metalness?: number;
}) {
  return (
    <mesh position={position} rotation={rotation} castShadow receiveShadow raycast={() => null}>
      <boxGeometry args={args} />
      <meshStandardMaterial color={color ?? '#ffffff'} map={map ?? null} roughness={roughness} metalness={metalness} />
    </mesh>
  );
}

function Rod({ from, to, r, color, metalness = 0.5 }: { from: Vec3; to: Vec3; r: number; color: string; metalness?: number }) {
  const { position, quaternion, length } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const d = b.clone().sub(a);
    return {
      position: a.add(b).multiplyScalar(0.5),
      length: d.length(),
      quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()),
    };
  }, [from, to]);
  return (
    <mesh position={position} quaternion={quaternion} castShadow raycast={() => null}>
      <cylinderGeometry args={[r, r, length, 10]} />
      <meshStandardMaterial color={color} metalness={metalness} roughness={0.4} />
    </mesh>
  );
}

/** Banco scolastico: piano con bordo, gambe in tubolare e traverse. */
function Table({
  x,
  z,
  w,
  d,
  y,
  map,
  color,
  legs = '#2b2522',
  edge = '#8a5a30',
  shadow,
}: {
  x: number;
  z: number;
  w: number;
  d: number;
  y: number;
  map?: THREE.Texture;
  color?: string;
  legs?: string;
  edge?: string;
  shadow: THREE.Texture;
}) {
  const lx = w / 2 - 0.08;
  const lz = d / 2 - 0.08;
  return (
    <group position={[x, 0, z]}>
      <Box args={[w, 0.034, d]} position={[0, y - 0.019, 0]} map={map} color={color} roughness={0.42} />
      <Box args={[w + 0.012, 0.022, d + 0.012]} position={[0, y - 0.034, 0]} color={edge} roughness={0.5} />
      <Box args={[w - 0.16, 0.07, 0.015]} position={[0, y - 0.09, lz]} color={legs} metalness={0.4} roughness={0.45} />
      <Box args={[w - 0.16, 0.07, 0.015]} position={[0, y - 0.09, -lz]} color={legs} metalness={0.4} roughness={0.45} />
      {[-1, 1].map((sx) => (
        <group key={sx}>
          {[-1, 1].map((sz) => (
            <Rod key={sz} from={[sx * lx, 0, sz * lz]} to={[sx * lx, y - 0.04, sz * lz]} r={0.022} color={legs} />
          ))}
          <Rod from={[sx * lx, 0.16, -lz]} to={[sx * lx, 0.16, lz]} r={0.014} color={legs} />
        </group>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]} raycast={() => null}>
        <planeGeometry args={[w * 1.35, d * 1.6]} />
        <meshBasicMaterial map={shadow} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Scaffale, asta delle borse, corda dei batik e piccoli dettagli dell'allestimento. */
function Structure({ wood }: { wood: THREE.Texture }) {
  const rolls = useMemo(() => {
    const rnd = seeded(8);
    return Array.from({ length: 11 }, (_, i) => ({
      y: 0.95 + rnd() * 0.07,
      z: -1.02 + (i % 4) * 0.055,
      x: -0.2 + (rnd() - 0.5) * 0.14,
      r: 0.018 + rnd() * 0.02,
      c: ['#a9723c', '#8a4a2a', '#c49a62', '#6d4a30', '#b1502e'][i % 5],
      tilt: (rnd() - 0.5) * 0.18,
    }));
  }, []);
  return (
    <group>
      {/* scaffale in legno di pino */}
      <group position={[-0.9, 0, -0.94]}>
        {[-1.12, 1.12].map((x) => (
          <group key={x}>
            <Box args={[0.07, 2.5, 0.06]} position={[x, 1.25, 0.15]} map={wood} />
            <Box args={[0.07, 2.5, 0.06]} position={[x, 1.25, -0.16]} map={wood} />
            {[0.55, 1.22, 1.82, 2.4].map((y) => (
              <Box key={y} args={[0.06, 0.07, 0.3]} position={[x, y - 0.05, 0]} map={wood} />
            ))}
          </group>
        ))}
        {[0.6, 1.22, 1.82].map((y) => (
          <Box key={y} args={[2.3, 0.04, 0.4]} position={[0, y, 0.01]} map={wood} />
        ))}
        <Box args={[2.3, 0.13, 0.035]} position={[0, 1.14, 0.2]} map={wood} />
        <Box args={[2.3, 0.09, 0.03]} position={[0, 2.44, -0.14]} map={wood} />
        <Box args={[0.06, 1.95, 0.025]} position={[-0.3, 1.4, -0.18]} rotation={[0, 0, 0.86]} map={wood} />
      </group>

      {/* scatola di cartone e oggetti arrotolati sul ripiano basso */}
      <Box args={[0.52, 0.3, 0.3]} position={[-0.2, 0.77, -0.96]} color="#b08a58" roughness={0.95} />
      {rolls.map((r, i) => (
        <mesh key={i} position={[r.x, r.y, r.z]} rotation={[0, r.tilt, Math.PI / 2]} castShadow raycast={() => null}>
          <cylinderGeometry args={[r.r, r.r, 0.46, 10]} />
          <meshStandardMaterial color={r.c} roughness={0.7} />
        </mesh>
      ))}

      {/* asta delle borse sui due montanti */}
      <Rod from={[1.32, 2.43, -0.82]} to={[3.4, 2.43, -0.82]} r={0.024} color="#c9b79a" metalness={0.1} />
      {[1.34, 3.38].map((x) => (
        <Box key={x} args={[0.09, 2.5, 0.07]} position={[x, 1.25, -0.88]} map={wood} />
      ))}

      {/* corda tesa dei batik, con le mollette blu */}
      <Rod from={[-4.45, 2.3, -0.98]} to={[-2.45, 2.25, -0.98]} r={0.008} color="#8f7b5e" metalness={0} />
      {[-3.2, -2.72].map((x) => (
        <Box key={x} args={[0.04, 0.12, 0.05]} position={[x, 2.25, -0.94]} rotation={[0, 0, 0.1]} color="#2a4f8f" />
      ))}
      <Rod from={[-4.45, 0, -1.02]} to={[-4.45, 2.34, -1.02]} r={0.016} color="#c9c3b6" />
      <Rod from={[-2.45, 0, -1.02]} to={[-2.45, 2.3, -1.02]} r={0.016} color="#c9c3b6" />

      {/* rialzo sotto le bambole */}
      <Box args={[0.95, 0.07, 0.22]} position={[2.3, 0.77, -0.56]} color="#5a3720" />
      <Box args={[0.24, 0.14, 0.18]} position={[1.55, 0.83, -0.62]} color="#c79b62" />
    </group>
  );
}

interface Props {
  /** zona inquadrata, oppure null nella visuale d'insieme */
  zone: ZoneId | null;
  active: boolean;
  selected: string | null;
  onPick: (id: string) => void;
  highQuality: boolean;
}

export default function Stall({ zone, active, selected, onPick }: Props) {
  const textures = useMemo(
    () => ({
      wood: woodTexture('#a96b34', 3, [1, 1]),
      pine: woodTexture('#c9a06a', 9, [1, 1]),
      shadow: shadowTexture(),
    }),
    [],
  );
  const [sign, plaque] = useTexture([cutUrl('insegna'), sceneUrl('targa.webp')]);
  sign.colorSpace = plaque.colorSpace = THREE.SRGBColorSpace;

  return (
    <group position={STALL_POS} rotation={[0, STALL_YAW, 0]} scale={STALL_SCALE}>
      <Structure wood={textures.pine} />

      {/* insegna originale in legno */}
      <Box args={[1.62, 0.45, 0.05]} position={[-0.9, 2.62, -0.8]} color="#d9bd8f" />
      <mesh position={[-0.9, 2.62, -0.773]} raycast={() => null}>
        <planeGeometry args={[1.58, (1.58 * 149) / 546]} />
        <meshBasicMaterial map={sign} toneMapped={false} />
      </mesh>

      {/* targa in pietra che si intravede dietro i tessuti */}
      <mesh position={[-2.28, 1.12, -1.15]} raycast={() => null}>
        <planeGeometry args={[0.62, 0.62]} />
        <meshBasicMaterial map={plaque} toneMapped={false} />
      </mesh>

      <Table x={-0.6} z={1.02} w={3.72} d={1.18} y={0.8} map={textures.wood} shadow={textures.shadow} />
      <Table x={2.28} z={-0.3} w={1.9} d={0.82} y={0.76} color="#efe7da" legs="#8c2f2a" shadow={textures.shadow} />
      <Table x={-3.45} z={-0.15} w={1.75} d={0.86} y={0.7} map={textures.wood} shadow={textures.shadow} />
      {[
        [3.98, 0.42],
        [5.04, 0.42],
        [3.98, 1.34],
        [5.04, 1.34],
      ].map(([x, z]) => (
        <Table key={`${x}${z}`} x={x} z={z} w={1.04} d={0.9} y={J} color="#eeeae2" legs="#7d2b26" edge="#b98a55" shadow={textures.shadow} />
      ))}

      {PLACEMENTS.map((item) => {
        const product = PRODUCT_BY_ID.get(item.id);
        const events = {
          onPick,
          selected: selected === item.id,
          showDot: active && !selected && !!product && product.zone === zone,
        };
        return item.kind === 'beads' ? (
          <BeadsItem key={item.id} item={item} {...events} />
        ) : (
          <CutoutItem key={item.id} item={item} shadow={textures.shadow} {...events} />
        );
      })}

      {BOARDS.map((board) => (
        <Board key={board.id} board={board} onPick={onPick} showDot={active && !selected && zone === 'gioielli'} selected={selected} />
      ))}
    </group>
  );
}
