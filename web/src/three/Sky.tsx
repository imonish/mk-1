// The live sky, drawn by one full-screen shader (see skyShader.ts).
// Loaded lazily by Background.tsx, so three.js never delays the first paint.
import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ScreenQuad } from '@react-three/drei';
import * as THREE from 'three';
import { fragmentShader, vertexShader } from './skyShader';
import { FLIGHT_MS } from '../intro';

interface Props {
  dark: boolean;
  strength: number; // 1 = full sky (landing, login), lower = calm (chat, admin)
  mobile: boolean;
  paused: boolean; // tab hidden
  flight: boolean; // play the opening flight out of the clouds
  onReady: () => void; // first frame drawn → Background shows the sky and starts the opening
}

function SkyQuad({ dark, strength, mobile, paused, flight, onReady }: Props) {
  const { gl, invalidate } = useThree();
  const pointer = useRef(new THREE.Vector2());
  const ready = useRef(false);
  const flightStart = useRef(-1);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uRes: { value: new THREE.Vector2(1, 1) },
          uScroll: { value: 0 },
          uDark: { value: dark ? 1 : 0 },
          uStrength: { value: strength },
          uPointer: { value: new THREE.Vector2() },
          uIntro: { value: flight ? 0 : 1 },
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  useEffect(() => () => material.dispose(), [material]);

  // The theme flips instantly: the circular reveal in useSettings does the transition.
  useEffect(() => {
    material.uniforms.uDark.value = dark ? 1 : 0;
    invalidate();
  }, [dark, material, invalidate]);

  // Clouds drift slowly, so 30 frames a second is plenty and saves battery.
  useEffect(() => {
    if (paused) return;
    const id = window.setInterval(() => invalidate(), 1000 / 30);
    const redraw = () => invalidate();
    const onPointer = (e: PointerEvent) => {
      pointer.current.set((e.clientX / window.innerWidth) * 2 - 1, -((e.clientY / window.innerHeight) * 2 - 1));
    };
    window.addEventListener('scroll', redraw, { passive: true });
    window.addEventListener('resize', redraw);
    if (!mobile) window.addEventListener('pointermove', onPointer, { passive: true });
    return () => {
      window.clearInterval(id);
      window.removeEventListener('scroll', redraw);
      window.removeEventListener('resize', redraw);
      window.removeEventListener('pointermove', onPointer);
    };
  }, [paused, mobile, invalidate]);

  useFrame((state, dt) => {
    const u = material.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    gl.getDrawingBufferSize(u.uRes.value);
    u.uScroll.value = window.scrollY / Math.max(1, window.innerHeight);
    u.uStrength.value = THREE.MathUtils.damp(u.uStrength.value, strength, 3, dt);
    u.uPointer.value.x = THREE.MathUtils.damp(u.uPointer.value.x, pointer.current.x, 1.5, dt);
    u.uPointer.value.y = THREE.MathUtils.damp(u.uPointer.value.y, pointer.current.y, 1.5, dt);
    if (!ready.current) {
      ready.current = true;
      requestAnimationFrame(onReady);
    }
    // The opening flight runs at the full frame rate so it stays smooth, then the sky drops to 30 fps.
    if (u.uIntro.value < 1) {
      if (flightStart.current < 0) flightStart.current = state.clock.elapsedTime;
      u.uIntro.value = Math.min(1, (state.clock.elapsedTime - flightStart.current) / (FLIGHT_MS / 1000));
      invalidate();
    }
  });

  return (
    <ScreenQuad frustumCulled={false}>
      <primitive object={material} attach="material" />
    </ScreenQuad>
  );
}

export default function Sky(props: Props) {
  // Soft clouds need no detail: drawing at half resolution keeps it light (never above 1.5x).
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * 0.5;
  return (
    <Canvas
      dpr={dpr}
      frameloop="demand"
      gl={{ antialias: false, alpha: false, powerPreference: 'low-power', depth: false, stencil: false }}
      style={{ position: 'absolute', inset: 0 }}
    >
      <SkyQuad {...props} />
    </Canvas>
  );
}
