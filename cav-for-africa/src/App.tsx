import { Component, lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Exterior from './components/Exterior';
import ProductSheet from './components/ProductSheet';
import PhotoTour from './components/PhotoTour';
import { Collection, GiftFinder } from './components/Panels';
import { AtriumBar, StallBar, TopBar } from './components/Hud';
import Loading from './components/Loading';
import { PRODUCT_BY_ID, type ZoneId } from './data/products';
import { coarsePointer, hasWebGL, reducedMotion } from './lib/device';
import { useFavorites } from './lib/favorites';
import { useRoute } from './lib/route';
import type { RigControls } from './three/CameraRig';
import type { Station } from './three/floorplan';

const loadExperience = () => import('./three/Experience');
const Experience = lazy(loadExperience);
const webgl = hasWebGL();

/** Se la scena 3D si rompe, si passa alla visita fotografica. */
class SceneBoundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export default function App() {
  const [route, go] = useRoute();
  const { scene, zone, product, panel, at } = route;
  const [saved, toggle] = useFavorites();
  const [three, setThree] = useState(webgl);
  const [ready, setReady] = useState(false);
  const [entering, setEntering] = useState(false);
  const [arriving, setArriving] = useState(false);
  const [curtain, setCurtain] = useState(false);
  const controls = useRef<RigControls | null>(null);
  const inside = scene !== 'esterno';

  // Il motore 3D si scarica in sottofondo mentre si guarda la facciata.
  useEffect(() => {
    if (!three) return;
    const timer = window.setTimeout(() => void loadExperience().catch(() => setThree(false)), 900);
    return () => window.clearTimeout(timer);
  }, [three]);

  useEffect(() => {
    if (!inside) setReady(false);
  }, [inside]);

  const enter = () => {
    void (three && loadExperience());
    if (reducedMotion()) {
      go({ scene: 'atrio', at: 'ingresso' });
      return;
    }
    setEntering(true);
    window.setTimeout(() => setCurtain(true), 900);
    window.setTimeout(() => {
      setArriving(true);
      setEntering(false);
      go({ scene: 'atrio', at: null });
    }, 1500);
  };

  // Il sipario di luce si apre quando la scena è davvero disegnata.
  useEffect(() => {
    if (!curtain || !inside) return;
    const timer = window.setTimeout(() => setCurtain(false), ready || !three ? 150 : 5000);
    return () => window.clearTimeout(timer);
  }, [curtain, inside, ready, three]);

  useEffect(() => {
    if (!arriving || !ready) return;
    const timer = window.setTimeout(() => setArriving(false), 4200);
    return () => window.clearTimeout(timer);
  }, [arriving, ready]);

  useEffect(() => {
    const name = product ? PRODUCT_BY_ID.get(product)?.name : null;
    document.title = name ? `${name} — Cavour for Africa` : 'Cavour for Africa — Entra nel Cavour';
  }, [product]);

  const enterStall = useCallback(() => {
    setArriving(false);
    go({ scene: 'bancarella', zone: null, product: null });
  }, [go]);

  const select = useCallback((id: string) => go({ product: id }), [go]);

  /** Clic su un oggetto della scena 3D. */
  const pick = useCallback(
    (id: string) => {
      const item = PRODUCT_BY_ID.get(id)!;
      if (scene === 'atrio') return enterStall();
      // Sul telefono, da lontano, il primo tocco avvicina la zona.
      if (coarsePointer && !zone && !product) return go({ zone: item.zone });
      go({ product: id, zone: item.zone });
    },
    [scene, zone, product, go, enterStall],
  );

  const selectFromList = useCallback(
    (id: string) => go(scene === 'bancarella' && three ? { product: id, zone: PRODUCT_BY_ID.get(id)!.zone } : { product: id }),
    [go, scene, three],
  );

  const goStation = useCallback(
    (station: Station) => {
      setArriving(false);
      controls.current?.walk(station);
      go({ at: station });
    },
    [go],
  );

  const setZone = useCallback((z: ZoneId | null) => go({ zone: z, product: null }), [go]);
  const closePanel = useCallback(() => go({ panel: null, product: null }), [go]);
  const lost = useCallback(() => setThree(false), []);
  const onReady = useCallback(() => setReady(true), []);

  const list = { saved, onSave: toggle, onSelect: selectFromList };

  return (
    <>
      {!inside && <Exterior entering={entering} onEnter={enter} />}

      {inside && (
        <div className="inside" data-sheet={!!product}>
          {three ? (
            <SceneBoundary onError={lost}>
              <Suspense fallback={<Loading />}>
                <Experience
                  scene={scene}
                  zone={zone}
                  product={product}
                  at={at}
                  arriving={arriving}
                  paused={!!panel}
                  controls={controls}
                  onEnterStall={enterStall}
                  onStation={goStation}
                  onZone={setZone}
                  onPick={pick}
                  onReady={onReady}
                  onLost={lost}
                />
              </Suspense>
            </SceneBoundary>
          ) : (
            <PhotoTour
              key="fallback"
              notice="Questo dispositivo non mostra la visuale 3D: ecco la bancarella in fotografia."
              onSelect={select}
              selected={product}
            />
          )}

          <TopBar
            scene={three ? scene : 'atrio'}
            savedCount={saved.length}
            onHome={() => go({ scene: 'esterno', zone: null, product: null, panel: null, at: null })}
            onAtrium={() => go({ scene: 'atrio', zone: null, product: null, at: null })}
            onGifts={() => go({ panel: 'regali', product: null })}
            onSaved={() => go({ panel: 'raccolta', product: null })}
            onPhotos={() => go({ panel: 'foto', product: null })}
          />

          {three && !panel && scene === 'atrio' && (
            <AtriumBar
              at={at}
              controls={controls}
              onEnterStall={enterStall}
              onStation={goStation}
              onPlan={() => go({ at: at === 'pianta' ? 'atrio' : 'pianta' })}
            />
          )}
          {three && !panel && !product && scene === 'bancarella' && (
            <StallBar zone={zone} onZone={setZone} onSelect={selectFromList} controls={controls} />
          )}

          {panel === 'regali' && <GiftFinder {...list} onClose={closePanel} />}
          {panel === 'raccolta' && <Collection {...list} onClose={closePanel} onBrowse={() => go({ panel: 'regali' })} />}
          {panel === 'foto' && three && <PhotoTour onClose={closePanel} onSelect={select} selected={product} />}

          {product && (
            <ProductSheet
              id={product}
              saved={saved.includes(product)}
              onSave={() => toggle(product)}
              onSelect={(id) => go(zone ? { product: id, zone: PRODUCT_BY_ID.get(id)!.zone } : { product: id }, true)}
              onClose={() => go({ product: null })}
            />
          )}
        </div>
      )}

      <div className="curtain" data-on={curtain} aria-hidden />
    </>
  );
}
