import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { PRODUCT_BY_ID } from '../data/products';
import { cutUrl } from '../lib/assets';
import { lowPower, reducedMotion } from '../lib/device';
import { effTilt, ratio, type Placement, type Vec3 } from './layout';
import { clothGeometry, depthOf, latheGeometry, planeGeometry, puffGeometry, shapeOf } from './shapes';

export interface ItemEvents {
  onPick: (id: string) => void;
  /** mostra il puntino "esplora" sugli oggetti */
  showDot: boolean;
  selected: boolean;
}

const HALO_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// Alone caldo che segue la sagoma dell'oggetto.
const HALO_FRAGMENT = /* glsl */ `
  uniform sampler2D map;
  uniform vec2 px;
  uniform float strength;
  varying vec2 vUv;
  float alphaAt(vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return 0.0;
    return texture2D(map, uv).a;
  }
  void main() {
    float a = 0.0;
    for (int i = 0; i < 12; i++) {
      float t = float(i) * 0.5235988;
      vec2 d = vec2(cos(t), sin(t));
      a += alphaAt(vUv + d * px) + alphaAt(vUv + d * px * 0.5);
    }
    a = min(1.0, a / 7.0) * (1.0 - alphaAt(vUv));
    if (a < 0.02) discard;
    gl_FragColor = vec4(1.0, 0.82, 0.5, a * strength);
  }
`;

export function useItemTexture(id: string) {
  const texture = useTexture(cutUrl(id));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function usePointerHandlers(id: string, onPick: (id: string) => void) {
  const [hover, setHover] = useState(false);
  const isProduct = PRODUCT_BY_ID.has(id);
  const handlers = isProduct
    ? {
        onPointerOver: (e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          setHover(true);
          document.body.style.cursor = 'pointer';
        },
        onPointerOut: () => {
          setHover(false);
          document.body.style.cursor = '';
        },
        onClick: (e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          // Un trascinamento per ruotare la visuale non è un clic.
          if (e.delta > 8) return;
          document.body.style.cursor = '';
          onPick(id);
        },
      }
    : {};
  return { hover: hover && isProduct, isProduct, handlers };
}

export function Label({ id, position }: { id: string; position: Vec3 }) {
  return (
    <Html position={position} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
      <span className="tag3d">{PRODUCT_BY_ID.get(id)?.name}</span>
    </Html>
  );
}

export function Dot({ position, phase = 0 }: { position: Vec3; phase?: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock, camera }) => {
    const g = ref.current;
    if (!g) return;
    g.quaternion.copy(camera.quaternion);
    // La parente può essere ruotata: si compensa per restare rivolti alla camera.
    if (g.parent) g.quaternion.premultiply(g.parent.getWorldQuaternion(new THREE.Quaternion()).invert());
    const s = reducedMotion() ? 1 : 1 + Math.sin(clock.elapsedTime * 2.4 + phase) * 0.18;
    g.scale.setScalar(s);
  });
  return (
    <group ref={ref} position={position} raycast={() => null}>
      <mesh renderOrder={5} raycast={() => null}>
        <circleGeometry args={[0.011, 16]} />
        <meshBasicMaterial color="#fff6e4" depthTest={false} transparent toneMapped={false} />
      </mesh>
      <mesh renderOrder={5} raycast={() => null}>
        <ringGeometry args={[0.019, 0.024, 24]} />
        <meshBasicMaterial color="#ffd28a" depthTest={false} transparent opacity={0.85} toneMapped={false} />
      </mesh>
    </group>
  );
}

interface CutoutProps extends ItemEvents {
  item: Exclude<Placement, { kind: 'beads' }>;
  shadow: THREE.Texture;
}

export function CutoutItem({ item, shadow, onPick, showDot, selected }: CutoutProps) {
  const { id, pos, w } = item;
  const texture = useItemTexture(id);
  const h = w * ratio(id);
  const { hover, isProduct, handlers } = usePointerHandlers(id, onPick);
  const body = useRef<THREE.Group>(null);
  const phase = useMemo(() => [...id].reduce((s, c) => s + c.charCodeAt(0), 0) % 7, [id]);

  const shape = shapeOf(id);
  const flat = item.kind === 'flat';
  const depth = shape === 'puff' ? depthOf(id, w) : shape === 'lathe' ? w / 2 : 0.02;
  // gli oggetti adagiati hanno il fondo quasi piatto
  const back = flat ? 0.15 : 0.8;
  const geometry = useMemo(() => {
    const image = texture.image as CanvasImageSource;
    if (shape === 'lathe') return latheGeometry(image, w, h);
    if (shape === 'puff') return puffGeometry(image, w, h, depthOf(id, w), back, lowPower ? 22 : 40);
    if (shape === 'cloth') return clothGeometry(w, h);
    return planeGeometry(w, h);
  }, [shape, texture, id, w, h, back]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  const halo = useMemo(
    () => ({
      uniforms: {
        map: { value: texture },
        px: { value: new THREE.Vector2(0.045, 0.045 * (w / h)) },
        strength: { value: 0 },
      },
    }),
    [texture, w, h],
  );
  const haloGeometry = useMemo(() => {
    // Un po' più grande del ritaglio, con le UV allargate di conseguenza.
    const g = new THREE.PlaneGeometry(w * 1.12, h + w * 0.12);
    const uv = g.attributes.uv;
    const sx = 1.12;
    const sy = (h + w * 0.12) / h;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (uv.getX(i) - 0.5) * sx + 0.5, (uv.getY(i) - 0.5) * sy + 0.5);
    }
    return g;
  }, [w, h]);

  const haloMaterial = useRef<THREE.ShaderMaterial>(null);
  const material = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(({ clock }, delta) => {
    const g = body.current;
    if (!g) return;
    const active = hover || selected;
    const k = 1 - Math.exp(-10 * Math.min(delta, 0.05));
    const lift = active ? (item.kind === 'hang' || item.kind === 'wall' ? 0.012 : 0.04) : 0;
    const scale = active ? 1.09 : 1;
    g.position.y += (lift - g.position.y) * k;
    g.scale.setScalar(g.scale.x + (scale - g.scale.x) * k);
    if (!reducedMotion()) {
      if (item.kind === 'hang') g.rotation.z = Math.sin(clock.elapsedTime * 0.8 + phase) * 0.012;
      // l'oggetto tondo sotto il cursore si lascia guardare di lato
      if (shape === 'lathe') g.rotation.y += ((hover ? Math.sin(clock.elapsedTime * 1.6) * 0.5 : 0) - g.rotation.y) * k;
    }
    if (material.current) {
      const c = material.current.color;
      c.setScalar(c.r + ((active ? 1.16 : 1) - c.r) * k);
    }
    if (haloMaterial.current) {
      const s = haloMaterial.current.uniforms.strength;
      s.value += ((active ? 0.95 : 0) - s.value) * k;
      haloMaterial.current.visible = s.value > 0.02;
    }
  });

  const a = flat ? effTilt(item.tilt) : 0;
  // Offset della mesh rispetto al punto di appoggio (o di sospensione).
  const offsetY = item.kind === 'hang' ? -h / 2 : h / 2;
  // il retro dell'oggetto adagiato resta sopra il piano
  const lie = flat && shape === 'puff' ? depth * back : 0;

  return (
    <group position={pos}>
      {item.kind === 'stand' && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]} raycast={() => null}>
          <planeGeometry args={[w * 1.25, Math.max(0.1, w * 0.55)]} />
          <meshBasicMaterial map={shadow} transparent depthWrite={false} />
        </mesh>
      )}
      {flat && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.003, (-h / 2) * Math.cos(a)]} raycast={() => null}>
          <planeGeometry args={[w * 1.2, h * Math.cos(a) * 1.35]} />
          <meshBasicMaterial map={shadow} transparent depthWrite={false} />
        </mesh>
      )}
      {/* supporto in legno sotto il lato sollevato */}
      {flat && h * Math.sin(a) > 0.05 && (
        <mesh position={[0, (h * Math.sin(a) * 0.55) / 2, -h * Math.cos(a) * 0.68]} receiveShadow raycast={() => null}>
          <boxGeometry args={[w * 0.55, h * Math.sin(a) * 0.55, 0.05]} />
          <meshStandardMaterial color="#6b4529" roughness={0.55} />
        </mesh>
      )}
      {flat && item.rim && (
        <group position={[0, (h / 2) * Math.sin(a), (-h / 2) * Math.cos(a)]} rotation={[a - Math.PI / 2, 0, 0]} scale={[1, h / w, 1]}>
          <mesh position={[0, 0, -0.012]} castShadow raycast={() => null}>
            <torusGeometry args={[w * 0.475, w * 0.06, 12, 48]} />
            <meshStandardMaterial color={item.rim} roughness={0.9} />
          </mesh>
          <mesh position={[0, 0, -0.035]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
            <cylinderGeometry args={[w * 0.48, w * 0.4, 0.05, 40, 1, true]} />
            <meshStandardMaterial color={item.rim} roughness={0.9} side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}

      {/* laccio dell'oggetto appeso */}
      {item.kind === 'hang' && item.rod && <Strap w={w} h={h} top={item.rod - pos[1]} color={item.strap ?? '#5a3a22'} />}

      <group rotation={flat ? [a - Math.PI / 2, 0, 0] : [0, 0, 0]}>
        <group ref={body} {...handlers}>
          <group position={[0, offsetY, lie]}>
            <mesh geometry={haloGeometry} position={[0, 0, shape === 'lathe' || shape === 'puff' ? -depth * back - 0.012 : -0.028]} raycast={() => null}>
              <shaderMaterial
                ref={haloMaterial}
                uniforms={halo.uniforms}
                vertexShader={HALO_VERTEX}
                fragmentShader={HALO_FRAGMENT}
                transparent
                depthWrite={false}
                visible={false}
              />
            </mesh>
            <mesh geometry={geometry} castShadow={shape !== 'plane'}>
              <meshBasicMaterial
                ref={material}
                map={texture}
                vertexColors={shape !== 'plane'}
                transparent
                alphaTest={shape === 'lathe' ? 0.05 : 0.35}
                side={THREE.DoubleSide}
                toneMapped={false}
              />
            </mesh>
          </group>
        </group>
      </group>

      {isProduct && showDot && !hover && !selected && (
        <Dot
          phase={phase}
          position={
            flat ? [0, (h / 2) * Math.sin(a) + depth + 0.03, (-h / 2) * Math.cos(a)] : [0, offsetY, shape === 'plane' ? 0.06 : depth + 0.03]
          }
        />
      )}
      {hover && !selected && (
        <Label
          id={id}
          position={item.kind === 'hang' ? [0, 0.08, 0.05] : flat ? [0, h * Math.sin(a) + 0.14, -h * Math.cos(a)] : [0, h + 0.1, 0]}
        />
      )}
    </group>
  );
}

/** Tracolla in cuoio che sale dalla borsa fino all'asta. */
function Strap({ w, h, top, color }: { w: number; h: number; top: number; color: string }) {
  const tubes = useMemo(
    () =>
      [-1, 1].map((side) => {
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(side * w * 0.38, -h * 0.1, 0.01),
          new THREE.Vector3(side * w * 0.3, top * 0.45, -0.015),
          new THREE.Vector3(side * 0.012, top, -0.01),
        );
        return new THREE.TubeGeometry(curve, 16, 0.009, 6);
      }),
    [w, h, top],
  );
  return (
    <group>
      {tubes.map((g, i) => (
        <mesh key={i} geometry={g} castShadow raycast={() => null}>
          <meshStandardMaterial color={color} roughness={0.6} />
        </mesh>
      ))}
      <mesh position={[0, top, 0]} rotation={[0, Math.PI / 2, 0]} raycast={() => null}>
        <torusGeometry args={[0.028, 0.007, 8, 18]} />
        <meshStandardMaterial color="#8d7a52" metalness={0.8} roughness={0.35} />
      </mesh>
    </group>
  );
}

export function BeadsItem({
  item,
  onPick,
  showDot,
  selected,
}: ItemEvents & { item: Extract<Placement, { kind: 'beads' }> }) {
  const { hover, handlers } = usePointerHandlers(item.id, onPick);
  const group = useRef<THREE.Group>(null);
  const beads = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.015, 0, 0),
      new THREE.Vector3(-0.085, -item.length * 0.45, 0.02),
      new THREE.Vector3(-0.045, -item.length * 0.88, 0.02),
      new THREE.Vector3(0, -item.length, 0.02),
      new THREE.Vector3(0.045, -item.length * 0.88, 0.02),
      new THREE.Vector3(0.085, -item.length * 0.45, 0.02),
      new THREE.Vector3(0.015, 0, 0),
    ]);
    return {
      cord: new THREE.TubeGeometry(curve, 48, 0.004, 5),
      list: curve.getSpacedPoints(58).map((p, i) => ({ p, color: item.colors[i % item.colors.length], r: i % 7 === 0 ? 0.022 : 0.014 })),
    };
  }, [item]);

  useFrame(({ clock }) => {
    if (group.current && !reducedMotion()) {
      group.current.rotation.z = Math.sin(clock.elapsedTime * 0.9 + item.pos[0] * 3) * 0.02;
    }
  });

  const active = hover || selected;
  return (
    <group position={item.pos}>
      <group ref={group} scale={active ? 1.08 : 1}>
        <mesh geometry={beads.cord} raycast={() => null}>
          <meshStandardMaterial color="#231a14" />
        </mesh>
        {beads.list.map((bead, i) => (
          <mesh key={i} position={bead.p} castShadow raycast={() => null}>
            <sphereGeometry args={[bead.r, 10, 8]} />
            <meshStandardMaterial color={bead.color} roughness={0.35} metalness={0.15} emissive={active ? '#7a5320' : '#000'} />
          </mesh>
        ))}
        {item.pendant && (
          <mesh position={[0, -item.length - 0.05, 0.03]} rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
            <cylinderGeometry args={[0.055, 0.055, 0.014, 28]} />
            <meshStandardMaterial color={item.pendant} metalness={0.65} roughness={0.35} emissive={active ? '#7a5320' : '#000'} />
          </mesh>
        )}
      </group>
      {/* area di tocco comoda */}
      <mesh position={[0, -item.length / 2, 0.03]} {...handlers}>
        <planeGeometry args={[0.24, item.length + 0.14]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {showDot && !active && <Dot position={[0, -item.length * 0.55, 0.06]} />}
      {hover && !selected && <Label id={item.id} position={[0, 0.07, 0.05]} />}
    </group>
  );
}
