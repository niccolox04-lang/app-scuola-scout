// Materiali dell'ambiente disegnati al volo: nessun file da scaricare.
import * as THREE from 'three';

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, tile?: [number, number]) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  if (tile) {
    // tile = misura in metri di una ripetizione (le UV dell'architettura sono in metri)
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(1 / tile[0], 1 / tile[1]);
  }
  return texture;
}

/** Generatore pseudo-casuale ripetibile: la scena è uguale a ogni visita. */
export function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function speckle(ctx: CanvasRenderingContext2D, n: number, colors: string[], max: number, seed: number) {
  const rnd = seeded(seed);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    ctx.fillRect(rnd() * ctx.canvas.width, rnd() * ctx.canvas.height, 1 + rnd() * max, 1 + rnd() * max);
  }
}

/** Pavimento: lastre chiare in graniglia con fasce scure, come nelle fotografie dell'atrio. */
export const floorTexture = () =>
  canvasTexture(
    1024,
    1024,
    (ctx) => {
      const rnd = seeded(3);
      ctx.fillStyle = '#d9d0bd';
      ctx.fillRect(0, 0, 1024, 1024);
      // quattro lastre per ripetizione, ognuna con un tono leggermente diverso
      for (let ix = 0; ix < 2; ix++)
        for (let iy = 0; iy < 2; iy++) {
          ctx.fillStyle = ['rgba(120,96,60,.05)', 'rgba(255,250,235,.12)', 'rgba(90,80,60,.03)'][Math.floor(rnd() * 3)];
          ctx.fillRect(ix * 512, iy * 512, 512, 512);
        }
      speckle(ctx, 14000, ['#c6baa2', '#e9e1d0', '#a89c85', '#cbbfa6', '#f2ecde', '#8e8676'], 3.2, 7);
      ctx.fillStyle = '#676b62';
      for (const o of [0, 512]) {
        ctx.fillRect(o, 0, 34, 1024);
        ctx.fillRect(0, o, 1024, 34);
      }
      speckle(ctx, 900, ['rgba(255,255,255,.18)', 'rgba(0,0,0,.18)'], 2, 19);
      ctx.strokeStyle = 'rgba(70,60,45,.35)';
      ctx.lineWidth = 2;
      for (const x of [34, 546]) for (const y of [34, 546]) ctx.strokeRect(x, y, 478, 478);
    },
    [2.6, 2.6],
  );

export const woodTexture = (base = '#a5672f', seed = 3, tile: [number, number] = [1.6, 0.8]) =>
  canvasTexture(
    512,
    256,
    (ctx) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 512, 256);
      const rnd = seeded(seed);
      for (let i = 0; i < 130; i++) {
        ctx.strokeStyle = rnd() > 0.5 ? 'rgba(60,28,8,.2)' : 'rgba(255,214,160,.13)';
        ctx.lineWidth = 0.5 + rnd() * 2.5;
        const y = rnd() * 256;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(170, y + rnd() * 14 - 7, 340, y + rnd() * 14 - 7, 512, y);
        ctx.stroke();
      }
    },
    tile,
  );

export const plasterTexture = (base: string, seed = 11, tile: [number, number] = [2, 2]) =>
  canvasTexture(
    256,
    256,
    (ctx) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, 256, 256);
      speckle(ctx, 1400, ['rgba(255,255,255,.1)', 'rgba(90,60,30,.05)'], 2, seed);
    },
    tile,
  );

/** Bacheca di sughero con fogli. */
export const noticeTexture = () =>
  canvasTexture(512, 384, (ctx) => {
    ctx.fillStyle = '#5b3a22';
    ctx.fillRect(0, 0, 512, 384);
    ctx.fillStyle = '#b58552';
    ctx.fillRect(18, 18, 476, 348);
    speckle(ctx, 1800, ['#9d6f3f', '#c99a66'], 3, 21);
    const rnd = seeded(5);
    const colors = ['#f4f0e6', '#f4f0e6', '#cfe4c6', '#f3dc8f', '#d8e2ee'];
    for (let i = 0; i < 9; i++) {
      const x = 40 + (i % 3) * 150 + rnd() * 20;
      const y = 40 + Math.floor(i / 3) * 105 + rnd() * 14;
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(x, y, 105, 84);
      ctx.fillStyle = 'rgba(40,40,40,.35)';
      for (let l = 0; l < 6; l++) ctx.fillRect(x + 10, y + 14 + l * 11, 40 + rnd() * 45, 3);
    }
  });

/** Cielo chiaro dietro i vetri. */
export const skyTexture = () =>
  canvasTexture(64, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#cfe3ee');
    g.addColorStop(0.6, '#f6efdc');
    g.addColorStop(1, '#d9c49c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
  });

/** Sfumatura tonda usata per le ombre di contatto. */
export const shadowTexture = () =>
  canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(25,12,4,.55)');
    g.addColorStop(0.55, 'rgba(25,12,4,.25)');
    g.addColorStop(1, 'rgba(25,12,4,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });

/** Sfumatura lineare: ombra nell'angolo tra parete e pavimento. */
export const occlusionTexture = () =>
  canvasTexture(8, 64, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 64);
    g.addColorStop(0, 'rgba(40,22,8,0)');
    g.addColorStop(1, 'rgba(40,22,8,.42)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 8, 64);
  });

/** Riquadro di sole che cade sul pavimento, con l'ombra dei montanti. */
export const sunPatchTexture = () =>
  canvasTexture(128, 128, (ctx) => {
    ctx.filter = 'blur(3px)';
    ctx.fillStyle = 'rgba(255,226,166,.5)';
    for (const x of [14, 68]) for (const y of [12, 68]) ctx.fillRect(x, y, 46, 48);
  });

/** Fascio di luce naturale dalle finestre. */
export const beamTexture = () =>
  canvasTexture(128, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, 'rgba(255,238,200,.55)');
    g.addColorStop(1, 'rgba(255,238,200,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 256);
    ctx.globalCompositeOperation = 'destination-in';
    const s = ctx.createLinearGradient(0, 0, 128, 0);
    s.addColorStop(0, 'transparent');
    s.addColorStop(0.5, '#000');
    s.addColorStop(1, 'transparent');
    ctx.fillStyle = s;
    ctx.fillRect(0, 0, 128, 256);
  });
