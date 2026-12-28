import { Suspense, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, PerformanceMonitor, useProgress } from '@react-three/drei';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { ZoneId } from '../data/products';
import type { At, Scene } from '../lib/route';
import { coarsePointer, lowPower } from '../lib/device';
import Loading from '../components/Loading';
import Architecture from './Architecture';
import Stall from './Stall';
import CameraRig, { type RigControls } from './CameraRig';
import { toWorld } from './views';
import { walker } from './walker';
import type { Station } from './floorplan';
import { ZONE_LABELS } from './layout';

export interface ExperienceProps {
  scene: Scene;
  zone: ZoneId | null;
  product: string | null;
  at: At | null;
  /** l'utente arriva dalla facciata: la camera avanza dal portone */
  arriving: boolean;
  /** la scena è coperta da un pannello: si ferma il disegno per risparmiare batteria */
  paused: boolean;
  controls: React.RefObject<RigControls | null>;
  onEnterStall: () => void;
  onStation: (station: Station) => void;
  onZone: (zone: ZoneId) => void;
  onPick: (id: string) => void;
  onReady: () => void;
  onLost: () => void;
}

function Ready({ onReady }: { onReady: () => void }) {
  const [done, setDone] = useState(false);
  // Segnala la prima immagine disegnata davvero, non il solo caricamento.
  useFrame(() => {
    if (!done) {
      setDone(true);
      onReady();
    }
  });
  return null;
}

function Progress() {
  const { progress } = useProgress();
  return <Loading progress={progress} />;
}

/** Riflessi d'ambiente per i materiali, generati sul dispositivo. */
function Environment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const generator = new THREE.PMREMGenerator(gl);
    const env = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.28;
    return () => {
      scene.environment = null;
      env.dispose();
      generator.dispose();
    };
  }, [gl, scene]);
  return null;
}

/** Faretto caldo sulla bancarella. Le ombre si calcolano una volta: la scena è ferma. */
function StallLight({ shadows }: { shadows: boolean }) {
  const light = useRef<THREE.SpotLight>(null);
  const { gl, scene } = useThree();
  useEffect(() => {
    const spot = light.current!;
    spot.target.position.set(-3.1, 0.7, 7.3);
    scene.add(spot.target);
    gl.shadowMap.autoUpdate = false;
    // ricalcolo a texture caricate
    const timers = [100, 900, 2500].map((ms) => window.setTimeout(() => (gl.shadowMap.needsUpdate = true), ms));
    return () => {
      timers.forEach(window.clearTimeout);
      scene.remove(spot.target);
    };
  }, [gl, scene]);
  return (
    <spotLight
      ref={light}
      position={[0.9, 4.25, 8.1]}
      angle={1.05}
      penumbra={0.75}
      intensity={34}
      decay={1.7}
      color="#ffe2b4"
      castShadow={shadows}
      shadow-mapSize={[2048, 2048]}
      shadow-bias={-0.0004}
      shadow-radius={4}
      shadow-camera-near={1}
      shadow-camera-far={11}
    />
  );
}

/** Indicatore sopra la bancarella, visibile mentre si cammina nell'atrio. */
function Beacon({ onEnterStall }: { onEnterStall: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useFrame(() => {
    // dai corridoi e dalla soglia delle scale non si vede: i muri non coprono le etichette
    const hidden = Math.abs(walker.x) > 4 || walker.z < 0.5;
    if (button.current) button.current.style.display = hidden ? 'none' : '';
  });
  return (
    <Html position={toWorld([-0.9, 3.35, -0.6])} center zIndexRange={[20, 0]}>
      <button ref={button} className="beacon" onClick={onEnterStall}>
        <span className="beacon-dot" />
        Scopri Cavour for Africa
      </button>
    </Html>
  );
}

/** Cartelli per proseguire nei corridoi e verso le scale. */
function Signs({ onStation }: { onStation: (station: Station) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const signs = [
    { id: 'ovest', label: '← Corridoio ovest', at: [-4.4, 2.5, -0.4] },
    { id: 'est', label: 'Corridoio est →', at: [4.4, 2.5, -0.4] },
    { id: 'scale', label: '↑ Scale', at: [0.3, 1.5, -3.2] },
  ] as const;
  useFrame(({ camera }) => {
    const forward = camera.getWorldDirection(new THREE.Vector3());
    signs.forEach((s, i) => {
      const el = refs.current[i];
      if (!el) return;
      const dx = s.at[0] - walker.x;
      const dz = s.at[2] - walker.z;
      const d = Math.hypot(dx, dz);
      const facing = (dx * forward.x + dz * forward.z) / d > 0.45;
      const show = facing && Math.abs(walker.x) < 2.8 && walker.z < 6 && d > 2.2;
      el.style.display = show ? '' : 'none';
    });
  });
  return (
    <>
      {signs.map((s, i) => (
        <Html key={s.id} position={[...s.at]} center zIndexRange={[20, 0]}>
          <button ref={(el) => void (refs.current[i] = el)} className="sign" style={{ display: 'none' }} onClick={() => onStation(s.id)}>
            {s.label}
          </button>
        </Html>
      ))}
    </>
  );
}

export default function Experience(props: ExperienceProps) {
  const { scene, zone, product, at, arriving, paused, controls, onEnterStall, onStation, onZone, onPick, onReady, onLost } = props;
  const maxDpr = lowPower ? 1 : Math.min(window.devicePixelRatio, coarsePointer ? 1.6 : 1.9);
  const [dpr, setDpr] = useState(maxDpr);
  const [ready, setReady] = useState(false);
  const atStall = scene === 'bancarella';
  const plan = !atStall && at === 'pianta';
  const walking = !atStall && !plan;

  // Alla chiusura della scena il motore rilascia il contesto WebGL: non è un guasto.
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      document.body.style.cursor = '';
    };
  }, []);

  return (
    <div className="stage">
      <Canvas
        dpr={dpr}
        shadows={lowPower ? false : 'percentage'}
        frameloop={paused ? 'never' : 'always'}
        gl={{ antialias: !lowPower, powerPreference: 'high-performance' }}
        camera={{ fov: 56, near: 0.1, far: 220, position: [0, 1.62, 17] }}
        onCreated={({ gl }) => {
          gl.toneMappingExposure = 1.05;
          gl.domElement.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            if (!closed.current) onLost();
          });
        }}
        aria-label="Visuale tridimensionale dell'atrio, dei corridoi, delle scale e della bancarella. I prodotti sono selezionabili anche dall'elenco."
      >
        <color attach="background" args={[plan ? '#1a120c' : '#e9dcc0']} />
        <fog attach="fog" args={['#d9ccb0', 17, 58]} />
        <hemisphereLight args={['#fff4df', '#8a7258', 1.35]} />
        <directionalLight position={[-4, 9, 8]} intensity={0.75} color="#ffe9c6" />
        <directionalLight position={[7, 5, -3]} intensity={0.35} color="#e4ecf2" />
        {/* luce dalle finestre in fondo ai corridoi e dal vano scala */}
        <pointLight position={[-20, 3, 1]} intensity={16} distance={16} color="#fff0d4" />
        <pointLight position={[20, 3, 1]} intensity={16} distance={16} color="#fff0d4" />
        <pointLight position={[0.2, 5.6, -5]} intensity={16} distance={10} color="#ffedc9" />
        <Environment />
        <PerformanceMonitor onDecline={() => setDpr(1)} />
        <Suspense fallback={null}>
          <StallLight shadows={!lowPower} />
          <Architecture walking={walking} plan={plan} />
          <Stall zone={zone} active={atStall} selected={product} onPick={onPick} highQuality={!lowPower} />
          <Ready
            onReady={() => {
              setReady(true);
              onReady();
            }}
          />
        </Suspense>
        {/* la camera parte quando la scena è pronta, così l'ingresso si vede per intero */}
        {ready && <CameraRig scene={scene} zone={zone} product={product} at={at} arriving={arriving} controls={controls} />}

        {ready && walking && !paused && (
          <>
            <Beacon onEnterStall={onEnterStall} />
            <Signs onStation={onStation} />
          </>
        )}
        {ready &&
          atStall &&
          !zone &&
          !product &&
          !paused &&
          ZONE_LABELS.map((z) => (
            <Html key={z.id} position={toWorld(z.anchor)} center zIndexRange={[20, 0]}>
              <button className="zone-pin" onClick={() => onZone(z.id)}>
                {z.label}
              </button>
            </Html>
          ))}
      </Canvas>
      {!ready && <Progress />}
    </div>
  );
}
