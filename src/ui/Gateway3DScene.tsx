import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Eye,
} from 'lucide-react';
import { Language } from '../engine/types';
import {
  PIPELINE_STAGES_3D,
  TrafficScenario,
  buildGatewayVaultScene,
} from '../three/gatewaySceneBuilder';
import { playClick } from './sound';

type CameraPresetId = 'overview' | 'core' | 'pipeline' | 'kit';

interface CameraPreset {
  id: CameraPresetId;
  label: Record<Language, string>;
  pos: [number, number, number];
  target: [number, number, number];
}

const CAMERA_PRESETS: CameraPreset[] = [
  {
    id: 'overview',
    label: { de: 'Gesamtansicht', en: 'Overview' },
    pos: [12.5, 9.2, 13.8],
    target: [0, 1.4, 0],
  },
  {
    id: 'core',
    label: { de: 'Gateway-Kern', en: 'Core Vault' },
    pos: [4.6, 3.8, 5.2],
    target: [0, 2.0, 0],
  },
  {
    id: 'pipeline',
    label: { de: '8-Stufen-Ring', en: 'Pipeline Ring' },
    pos: [14.0, 5.5, 0.5],
    target: [2.5, 1.5, 0],
  },
  {
    id: 'kit',
    label: { de: 'Agent Kit', en: 'Agent Kit' },
    pos: [-1.5, 4.2, -13.2],
    target: [-5.4, 1.4, -7.8],
  },
];

// Pre-allocated scratch vectors outside render loop (zero GC per frame)
const _camGoalPos = new THREE.Vector3();
const _camGoalTarget = new THREE.Vector3();
const _packetPos = new THREE.Vector3();
const _pointerNdc = new THREE.Vector2();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface Gateway3DSceneProps {
  lang: Language;
  onBackToMap: () => void;
}

export const Gateway3DScene: React.FC<Gateway3DSceneProps> = ({ lang, onBackToMap }) => {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);

  const [dockOpen, setDockOpen] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('overview');
  const [explodeAmount, setExplodeAmount] = useState(0);
  const [scenario, setScenario] = useState<TrafficScenario>('allow');
  const [selectedStageIdx, setSelectedStageIdx] = useState<number>(2);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Refs synced to Three.js loop so React UI updates never recreate WebGLRenderer
  const explodeTargetRef = useRef(0);
  const scenarioRef = useRef<TrafficScenario>('allow');
  const selectedStageRef = useRef<number>(2);
  const cameraTransitionRef = useRef<{
    active: boolean;
    pos: [number, number, number];
    target: [number, number, number];
  }>({
    active: false,
    pos: CAMERA_PRESETS[0].pos,
    target: CAMERA_PRESETS[0].target,
  });

  useEffect(() => {
    explodeTargetRef.current = explodeAmount;
  }, [explodeAmount]);

  useEffect(() => {
    scenarioRef.current = scenario;
  }, [scenario]);

  useEffect(() => {
    selectedStageRef.current = selectedStageIdx;
  }, [selectedStageIdx]);

  // Keyboard shortcut H to toggle bottom control dock
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'h' || e.key === 'H') {
        setDockOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const triggerCameraPreset = (preset: CameraPreset) => {
    playClick();
    setCameraPreset(preset.id);
    cameraTransitionRef.current = {
      active: true,
      pos: preset.pos,
      target: preset.target,
    };
  };

  // Mount Three.js WebGLRenderer once inside isolated ref container
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(
        lang === 'de'
          ? 'WebGL konnte in diesem Browser nicht initialisiert werden.'
          : 'WebGL could not be initialized in this browser.'
      );
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth || window.innerWidth, mount.clientHeight || window.innerHeight);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    mount.innerHTML = '';
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1220);
    scene.fog = new THREE.FogExp2(0x0b1220, 0.022);

    // Mandatory studio environment map via RoomEnvironment on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      46,
      (mount.clientWidth || window.innerWidth) / (mount.clientHeight || window.innerHeight),
      0.1,
      160
    );
    camera.position.set(...CAMERA_PRESETS[0].pos);

    // Warm key directional light + cool sky/ground HemisphereLight fill + rim backlight
    const hemiLight = new THREE.HemisphereLight(0x7cc4f5, 0x162033, 0.95);
    hemiLight.position.set(0, 30, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.25);
    keyLight.position.set(12, 18, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 48;
    const d = 16;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rimLight.position.set(-14, 10, -12);
    scene.add(rimLight);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const handles = buildGatewayVaultScene(scene, maxAniso, isSoftwareGl);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 4.2;
    controls.maxDistance = 30;
    controls.maxPolarAngle = Math.PI / 2 - 0.06;
    controls.target.set(...CAMERA_PRESETS[0].target);
    controls.update();

    // Cancel scripted camera transition immediately when user interacts
    const onControlStart = () => {
      cameraTransitionRef.current.active = false;
    };
    controls.addEventListener('start', onControlStart);

    // Raycasting restricted strictly to the 8 lightweight portal hit boxes
    const raycaster = new THREE.Raycaster();
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastHoverTime = 0;

    const updateNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      const moved = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (moved > 8) return;
      updateNdc(e);
      raycaster.setFromCamera(_pointerNdc, camera);
      const hits = raycaster.intersectObjects(handles.interactables, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.stageIndex;
        if (typeof idx === 'number') {
          playClick();
          setSelectedStageIdx(idx);
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverTime < 65) return;
      lastHoverTime = now;
      updateNdc(e);
      raycaster.setFromCamera(_pointerNdc, camera);
      const hits = raycaster.intersectObjects(handles.interactables, false);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const onResize = () => {
      const w = mount.clientWidth || window.innerWidth;
      const h = mount.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // Frame pacing: rAF on GPU, fenceSync + 80ms afterDraw on Software WebGL
    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let currentExplode = 0;
    let packetProgress = 0;

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      // Smooth exponential damping for exploded-view core separation
      const explodeAlpha = 1 - Math.exp(-7 * dt);
      currentExplode += (explodeTargetRef.current - currentExplode) * explodeAlpha;
      for (const part of handles.coreExplodeParts) {
        part.obj.position.y = part.baseY + part.offsetY * currentExplode;
      }

      // Rotate inner cryptographic core & packet shells
      handles.coreRotor.rotation.y += dt * 0.65;
      handles.coreRotor.rotation.x = Math.sin(now * 0.0008) * 0.18;

      // Packet flow animation along 8-stage spline
      const activeScenario = scenarioRef.current;
      const stopT =
        activeScenario === 'policy_403'
          ? 0.34 // Stage 3: Policies
          : activeScenario === 'injection_block'
          ? 0.56 // Stage 5: Injection
          : 1.0;

      packetProgress += dt * 0.14;
      if (packetProgress > stopT + 0.16) {
        packetProgress = 0;
      }
      const clampedT = Math.min(packetProgress, stopT);
      handles.packetCurve.getPointAt(Math.min(0.999, Math.max(0, clampedT)), _packetPos);
      handles.packetMesh.position.copy(_packetPos);
      handles.packetMesh.rotation.y += dt * 2.2;
      handles.packetMesh.rotation.z += dt * 1.4;

      const blockedNow = activeScenario !== 'allow' && packetProgress >= stopT - 0.015;
      if (blockedNow) {
        handles.packetCoreMat.color.setHex(0xf43f5e);
        handles.packetCoreMat.emissive.setHex(0xe11d48);
      } else {
        handles.packetCoreMat.color.setHex(0x38bdf8);
        handles.packetCoreMat.emissive.setHex(0x0284c7);
      }

      // Highlight selected & blocked pipeline portal trim bars
      const selIdx = selectedStageRef.current;
      const blockStageIdx =
        activeScenario === 'policy_403' ? 2 : activeScenario === 'injection_block' ? 4 : -1;

      for (let i = 0; i < handles.portalTrimMaterials.length; i++) {
        const mat = handles.portalTrimMaterials[i];
        if (i === blockStageIdx) {
          mat.color.setHex(0xf43f5e);
          mat.emissive.setHex(0xbe123c);
          mat.emissiveIntensity = 1.6;
        } else if (i === selIdx) {
          mat.color.setHex(0xfbbf24);
          mat.emissive.setHex(0xd97706);
          mat.emissiveIntensity = 1.4;
        } else {
          mat.color.setHex(0x38bdf8);
          mat.emissive.setHex(0x0284c7);
          mat.emissiveIntensity = 0.75;
        }
      }

      // Exponentially damped scripted camera preset glide
      if (cameraTransitionRef.current.active) {
        const camAlpha = 1 - Math.exp(-5.5 * dt);
        _camGoalPos.set(...cameraTransitionRef.current.pos);
        _camGoalTarget.set(...cameraTransitionRef.current.target);
        camera.position.lerp(_camGoalPos, camAlpha);
        controls.target.lerp(_camGoalTarget, camAlpha);
        if (
          camera.position.distanceTo(_camGoalPos) < 0.06 &&
          controls.target.distanceTo(_camGoalTarget) < 0.06
        ) {
          camera.position.copy(_camGoalPos);
          controls.target.copy(_camGoalTarget);
          cameraTransitionRef.current.active = false;
        }
      }

      controls.update();
      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      controls.removeEventListener('start', onControlStart);
      controls.dispose();
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);

      for (const g of handles.disposables.geometries) g.dispose();
      for (const m of handles.disposables.materials) m.dispose();
      for (const tex of handles.disposables.textures) tex.dispose();
      envTarget.dispose();
      renderer.dispose();
    };
  }, [lang]);

  const activeStage = PIPELINE_STAGES_3D[selectedStageIdx] ?? PIPELINE_STAGES_3D[0];

  return (
    <div
      className="fixed inset-0 bg-[#0B1220] text-slate-100 overflow-hidden select-none"
      data-testid="gateway-3d-viewport"
      data-scenario={scenario}
      data-preset={cameraPreset}
    >
      {/* Dedicated isolated WebGL canvas container (zero sibling React churn inside) */}
      <div ref={canvasMountRef} className="w-full h-full" />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center p-6">
          <div className="max-w-md rounded-xl border border-rose-500/40 bg-[#111B2E] p-6 text-center space-y-3">
            <p className="text-sm text-rose-300">{webglError}</p>
            <button
              type="button"
              onClick={onBackToMap}
              className="px-4 py-2 rounded-lg bg-sky-500 text-slate-950 font-semibold text-xs"
            >
              {lang === 'de' ? 'Zurück zur Campus-Karte' : 'Back to Campus Map'}
            </button>
          </div>
        </div>
      )}

      {/* Minimal Top-Left Title & Exit Chip (solid rgba surface, no backdrop-filter) */}
      <div
        className="fixed top-4 left-4 z-20 flex items-center gap-3 rounded-xl border border-slate-700/80 px-3.5 py-2.5"
        style={{ backgroundColor: 'rgba(11, 18, 32, 0.92)' }}
      >
        <button
          type="button"
          onClick={() => {
            playClick();
            onBackToMap();
          }}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-slate-200 hover:border-sky-400 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          {lang === 'de' ? 'Campus' : 'Campus'}
        </button>
        <div>
          <h1 className="font-display font-bold text-sm leading-tight text-white">
            {lang === 'de' ? '3D Gateway-Vault · Acme GmbH' : '3D Gateway Vault · Acme GmbH'}
          </h1>
          <p className="text-[11px] font-mono text-sky-400">
            {activeStage.label[lang]} · {activeStage.httpOnBlock}
          </p>
        </div>
      </div>

      {/* Unified Collapsible Bottom Control Dock (<= 15% viewport, zero side cards, no backdrop-filter) */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-[min(940px,94vw)] flex flex-col items-center">
        <button
          type="button"
          onClick={() => {
            playClick();
            setDockOpen((v) => !v);
          }}
          aria-expanded={dockOpen}
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-t-lg border border-b-0 border-slate-700/90 text-[11px] font-mono text-slate-300 hover:text-white transition-colors"
          style={{ backgroundColor: 'rgba(14, 23, 41, 0.94)' }}
        >
          {dockOpen ? (
            <>
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              {lang === 'de' ? 'Steuerung ausblenden (H)' : 'Hide Controls (H)'}
            </>
          ) : (
            <>
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              {lang === 'de' ? 'Steuerung einblenden (H)' : 'Show Controls (H)'}
            </>
          )}
        </button>

        {dockOpen && (
          <div
            className="w-full rounded-xl border border-slate-700/90 px-4 py-3 space-y-2.5 shadow-2xl"
            style={{ backgroundColor: 'rgba(14, 23, 41, 0.95)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Camera Presets */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-400 mr-1">
                  <Eye className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  {lang === 'de' ? 'Kamera' : 'Camera'}
                </span>
                {CAMERA_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => triggerCameraPreset(preset)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                      cameraPreset === preset.id
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'bg-slate-800/90 text-slate-300 hover:text-white'
                    }`}
                  >
                    {preset.label[lang]}
                  </button>
                ))}
              </div>

              {/* Traffic Scenario Switcher */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setScenario('allow');
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    scenario === 'allow'
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'bg-slate-800/90 text-slate-300 hover:text-white'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  {lang === 'de' ? 'Allow-Flow' : 'Allow Flow'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setScenario('policy_403');
                    setSelectedStageIdx(2);
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    scenario === 'policy_403'
                      ? 'bg-rose-500 text-white font-semibold'
                      : 'bg-slate-800/90 text-slate-300 hover:text-white'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  Policy 403
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playClick();
                    setScenario('injection_block');
                    setSelectedStageIdx(4);
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                    scenario === 'injection_block'
                      ? 'bg-rose-500 text-white font-semibold'
                      : 'bg-slate-800/90 text-slate-300 hover:text-white'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  Injection Block
                </button>
              </div>
            </div>

            {/* Bottom Row: Exploded Core Slider + Stage Inspector Readout */}
            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-800 text-xs">
              <label className="flex items-center gap-2.5 shrink-0">
                <Layers className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                <span className="font-mono text-slate-300">
                  {lang === 'de' ? 'Explosionsansicht' : 'Exploded Core'}
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(explodeAmount * 100)}
                  onChange={(e) => setExplodeAmount(Number(e.target.value) / 100)}
                  aria-label={lang === 'de' ? 'Explosionsansicht Kern' : 'Exploded core view'}
                  className="w-28 accent-sky-400 cursor-pointer"
                />
                <span className="font-mono text-sky-400 w-9 tabular-nums">
                  {Math.round(explodeAmount * 100)}%
                </span>
              </label>

              <div className="flex items-center gap-2 min-w-0 flex-1 justify-end text-right">
                <span className="font-mono text-amber-400 shrink-0">{activeStage.label[lang]}:</span>
                <span className="text-slate-300 truncate">{activeStage.role[lang]}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
