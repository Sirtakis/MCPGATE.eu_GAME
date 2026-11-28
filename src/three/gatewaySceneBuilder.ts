import * as THREE from 'three';

export interface PipelineStageMeta {
  id: string;
  index: number;
  label: { de: string; en: string };
  role: { de: string; en: string };
  httpOnBlock: string;
  angleRad: number;
  position: THREE.Vector3;
}

export type TrafficScenario = 'allow' | 'policy_403' | 'injection_block';

export const PIPELINE_STAGES_3D: Omit<PipelineStageMeta, 'position'>[] = [
  {
    id: 'admission',
    index: 0,
    label: { de: '1. Einlass', en: '1. Admission' },
    role: {
      de: 'Prüft POST, JSON-RPC, SHA-256 Token-Hash, Rate-Limit (60/min) & Session.',
      en: 'Validates POST, JSON-RPC, SHA-256 token hash, 60/min rate limit & session.',
    },
    httpOnBlock: 'HTTP 401 / 429',
    angleRad: -Math.PI * 0.65,
  },
  {
    id: 'scope',
    index: 1,
    label: { de: '2. Scope', en: '2. Scope' },
    role: {
      de: 'Erzwingt tools:list und tools:call Scopes je Principal-Token.',
      en: 'Enforces tools:list and tools:call scopes per principal token.',
    },
    httpOnBlock: 'HTTP 403 · -32001',
    angleRad: -Math.PI * 0.46,
  },
  {
    id: 'policy',
    index: 2,
    label: { de: '3. Policies', en: '3. Policies' },
    role: {
      de: 'Default-Deny-Regelwerk wertet explizite Allow/Deny-Regeln aus.',
      en: 'Default-deny rule engine evaluates explicit allow and deny policies.',
    },
    httpOnBlock: 'HTTP 403 · Policy',
    angleRad: -Math.PI * 0.28,
  },
  {
    id: 'pii',
    index: 3,
    label: { de: '4. PII-Schutz', en: '4. PII Masking' },
    role: {
      de: 'Maskiert Gehälter, IBANs und E-Mails vor Upstream-Aufrufen.',
      en: 'Masks salaries, IBANs, and personal emails before upstream calls.',
    },
    httpOnBlock: 'REDACTED / 403',
    angleRad: -Math.PI * 0.09,
  },
  {
    id: 'injection',
    index: 4,
    label: { de: '5. Injection', en: '5. Injection' },
    role: {
      de: 'Stoppt indirekte Prompt-Injections und Canary-Exfiltrationen.',
      en: 'Blocks indirect prompt injections and canary exfiltration attempts.',
    },
    httpOnBlock: 'HTTP 403 · Taint',
    angleRad: Math.PI * 0.09,
  },
  {
    id: 'approval',
    index: 5,
    label: { de: '6. Freigabe', en: '6. Four-Eyes' },
    role: {
      de: 'Pausiert kritische Aufrufe bis zur Zweitfreigabe (Vier-Augen-Prinzip).',
      en: 'Holds high-risk actions pending second-admin four-eyes approval.',
    },
    httpOnBlock: 'HTTP 202 / 403',
    angleRad: Math.PI * 0.28,
  },
  {
    id: 'upstream',
    index: 6,
    label: { de: '7. Upstream', en: '7. Upstream' },
    role: {
      de: 'Leitet bereinigte Aufrufe an CRM-, HR- oder ERP-MCP-Server weiter.',
      en: 'Routes sanitized tool calls to Acme CRM, HR, or ERP MCP servers.',
    },
    httpOnBlock: 'HTTP 502 / 504',
    angleRad: Math.PI * 0.46,
  },
  {
    id: 'audit',
    index: 7,
    label: { de: '8. Audit-Kette', en: '8. Audit Chain' },
    role: {
      de: 'Schreibt jeden erlaubten & blockierten Aufruf in die SHA-256-Hashkette.',
      en: 'Appends every allowed & blocked call to the tamper-evident SHA-256 chain.',
    },
    httpOnBlock: 'SHA-256 SIGNED',
    angleRad: Math.PI * 0.65,
  },
];

export interface GatewaySceneHandles {
  stages: PipelineStageMeta[];
  interactables: THREE.Object3D[];
  portalTrimMaterials: THREE.MeshStandardMaterial[];
  coreExplodeParts: { obj: THREE.Object3D; baseY: number; offsetY: number }[];
  coreRotor: THREE.Group;
  packetMesh: THREE.Group;
  packetCoreMat: THREE.MeshStandardMaterial;
  packetCurve: THREE.CatmullRomCurve3;
  disposables: {
    geometries: THREE.BufferGeometry[];
    materials: THREE.Material[];
    textures: THREE.Texture[];
  };
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(2, 6, 23, 0.72)');
  grad.addColorStop(0.55, 'rgba(2, 6, 23, 0.28)');
  grad.addColorStop(1, 'rgba(2, 6, 23, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFloorTextures(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d')!;

  actx.fillStyle = '#111b2e';
  actx.fillRect(0, 0, size, size);

  // Subtle architectural brushed slate tiles
  for (let i = 0; i < 1200; i++) {
    const x = (i * 97) % size;
    const y = (i * 53) % size;
    actx.fillStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.025)' : 'rgba(255, 255, 255, 0.018)';
    actx.fillRect(x, y, 28, 2);
  }

  // Tile seam grid
  actx.strokeStyle = '#1e2f4d';
  actx.lineWidth = 2;
  const step = 64;
  for (let p = 0; p <= size; p += step) {
    actx.beginPath();
    actx.moveTo(p, 0);
    actx.lineTo(p, size);
    actx.stroke();
    actx.beginPath();
    actx.moveTo(0, p);
    actx.lineTo(size, p);
    actx.stroke();
  }

  // Subtle cyan technical corner ticks
  actx.fillStyle = 'rgba(56, 189, 248, 0.24)';
  for (let x = 0; x < size; x += 128) {
    for (let y = 0; y < size; y += 128) {
      actx.fillRect(x - 2, y - 2, 5, 5);
    }
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(14, 14);
  albedo.anisotropy = maxAnisotropy;

  // Grayscale micro-relief bump/roughness map (linear space)
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;
  bctx.fillStyle = '#909090';
  bctx.fillRect(0, 0, size, size);
  bctx.strokeStyle = '#404040';
  bctx.lineWidth = 3;
  for (let p = 0; p <= size; p += step) {
    bctx.beginPath();
    bctx.moveTo(p, 0);
    bctx.lineTo(p, size);
    bctx.stroke();
    bctx.beginPath();
    bctx.moveTo(0, p);
    bctx.lineTo(size, p);
    bctx.stroke();
  }
  const bump = new THREE.CanvasTexture(bumpCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(14, 14);
  bump.anisotropy = maxAnisotropy;

  return { albedo, bump };
}

function createHexShape(radius: number): THREE.Shape {
  const shape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return shape;
}

export function buildGatewayVaultScene(
  scene: THREE.Scene,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): GatewaySceneHandles {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const interactables: THREE.Object3D[] = [];
  const portalTrimMaterials: THREE.MeshStandardMaterial[] = [];
  const coreExplodeParts: { obj: THREE.Object3D; baseY: number; offsetY: number }[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- Shared PBR Material Palette (deliberate roughness/metalness variation) ---
  const darkSlateMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.78,
      metalness: 0.22,
    })
  );
  const brushedSteelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x94a3b8,
      roughness: 0.28,
      metalness: 0.88,
      anisotropy: 0.75,
    })
  );
  const anodizedBlueMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0f2744,
      roughness: 0.42,
      metalness: 0.65,
    })
  );
  const copperAccentMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xd98a3c,
      roughness: 0.22,
      metalness: 0.92,
      anisotropy: 0.8,
    })
  );
  const opticalGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x7dd3fc,
      roughness: 0.08,
      metalness: 0.05,
      transmission: isSoftwareGl ? 0 : 0.88,
      transparent: true,
      opacity: isSoftwareGl ? 0.34 : 0.96,
      ior: 1.52,
      thickness: 0.8,
      clearcoat: 1.0,
      depthWrite: false,
    })
  );
  const portalGlassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      roughness: 0.12,
      metalness: 0.1,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    })
  );

  // --- Contact Shadow Utility ---
  const shadowTex = createRadialShadowTexture();
  textures.push(shadowTex);
  const shadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    })
  );
  const shadowCircleGeo = trackGeo(new THREE.CircleGeometry(1, 24));
  shadowCircleGeo.rotateX(-Math.PI / 2);

  const addContactShadow = (parent: THREE.Object3D, radius: number, x = 0, z = 0) => {
    const disc = new THREE.Mesh(shadowCircleGeo, shadowMat);
    disc.scale.set(radius, 1, radius);
    disc.position.set(x, 0.015, z);
    parent.add(disc);
  };

  // --- Architectural Chamber Floor & Raised Conduit Ring ---
  const floorMaps = createFloorTextures(maxAnisotropy);
  textures.push(floorMaps.albedo, floorMaps.bump);

  const floorGeo = trackGeo(new THREE.PlaneGeometry(140, 140, 1, 1));
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorMaps.albedo,
      bumpMap: floorMaps.bump,
      bumpScale: 0.04,
      roughnessMap: floorMaps.bump,
      roughness: 0.72,
      metalness: 0.18,
    })
  );
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.receiveShadow = true;
  scene.add(floorMesh);

  // Raised circular walkway deck (offset Y >= 0.025 to prevent coplanar Z-fighting)
  const deckGeo = trackGeo(new THREE.RingGeometry(4.2, 8.6, 64));
  deckGeo.rotateX(-Math.PI / 2);
  const deckMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x16243d,
      roughness: 0.65,
      metalness: 0.3,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.position.y = 0.025;
  deckMesh.receiveShadow = true;
  scene.add(deckMesh);

  // =========================================================================
  // 1. CENTRAL GATEWAY CORE VAULT (Composite 9-part THREE.Group, grounded y=0)
  // =========================================================================
  const vaultGroup = new THREE.Group();
  addContactShadow(vaultGroup, 3.6);

  // Part 1: Beveled hexagonal armored plinth (ExtrudeGeometry)
  const plinthShape = createHexShape(2.75);
  const plinthGeo = trackGeo(
    new THREE.ExtrudeGeometry(plinthShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 2,
    })
  );
  plinthGeo.rotateX(-Math.PI / 2);
  const plinthMesh = new THREE.Mesh(plinthGeo, darkSlateMat);
  plinthMesh.position.y = 0.08;
  plinthMesh.castShadow = true;
  plinthMesh.receiveShadow = true;
  vaultGroup.add(plinthMesh);

  // Part 2: Lathe-turned copper-gold thermal collar (LatheGeometry)
  const collarPoints = [
    new THREE.Vector2(1.45, 0),
    new THREE.Vector2(1.88, 0.08),
    new THREE.Vector2(1.92, 0.34),
    new THREE.Vector2(1.62, 0.56),
    new THREE.Vector2(1.42, 0.56),
  ];
  const collarGeo = trackGeo(new THREE.LatheGeometry(collarPoints, 32));
  const collarMesh = new THREE.Mesh(collarGeo, copperAccentMat);
  collarMesh.position.y = 0.54;
  collarMesh.castShadow = true;
  vaultGroup.add(collarMesh);
  coreExplodeParts.push({ obj: collarMesh, baseY: 0.54, offsetY: 0.35 });

  // Part 3: Inner armored titanium core cylinder
  const innerCoreGeo = trackGeo(new THREE.CylinderGeometry(1.18, 1.32, 1.85, 24));
  const innerCoreMesh = new THREE.Mesh(innerCoreGeo, anodizedBlueMat);
  innerCoreMesh.position.y = 1.95;
  innerCoreMesh.castShadow = true;
  vaultGroup.add(innerCoreMesh);
  coreExplodeParts.push({ obj: innerCoreMesh, baseY: 1.95, offsetY: 0.9 });

  // Part 4: Rotating internal SHA-256 cryptographic rotor assembly (multi-part)
  const coreRotor = new THREE.Group();
  coreRotor.position.y = 2.05;
  const rotorRingGeo = trackGeo(new THREE.TorusGeometry(0.92, 0.065, 14, 36));
  const rotorGlowMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.5,
    })
  );
  const rotorRing1 = new THREE.Mesh(rotorRingGeo, rotorGlowMat);
  const rotorRing2 = new THREE.Mesh(rotorRingGeo, copperAccentMat);
  rotorRing2.rotation.x = Math.PI / 2;
  const rotorCrystalGeo = trackGeo(new THREE.OctahedronGeometry(0.46, 0));
  const rotorCrystal = new THREE.Mesh(rotorCrystalGeo, rotorGlowMat);
  coreRotor.add(rotorRing1, rotorRing2, rotorCrystal);
  vaultGroup.add(coreRotor);
  coreExplodeParts.push({ obj: coreRotor, baseY: 2.05, offsetY: 1.55 });

  // Part 5: 6 vertical brushed-steel containment ribs + copper busbars
  const ribGeo = trackGeo(new THREE.BoxGeometry(0.18, 2.25, 0.36));
  const busbarGeo = trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 2.1, 10));
  const ribGroup = new THREE.Group();
  ribGroup.position.y = 2.05;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rib = new THREE.Mesh(ribGeo, brushedSteelMat);
    rib.position.set(Math.cos(a) * 1.48, 0, Math.sin(a) * 1.48);
    rib.rotation.y = -a;
    rib.castShadow = true;
    ribGroup.add(rib);

    const bus = new THREE.Mesh(busbarGeo, copperAccentMat);
    bus.position.set(Math.cos(a + Math.PI / 6) * 1.36, 0, Math.sin(a + Math.PI / 6) * 1.36);
    ribGroup.add(bus);
  }
  vaultGroup.add(ribGroup);
  coreExplodeParts.push({ obj: ribGroup, baseY: 2.05, offsetY: 1.15 });

  // Part 6: Optical glass containment vessel (depthWrite: false, renderOrder: 4)
  const glassDomeGeo = trackGeo(new THREE.CylinderGeometry(1.56, 1.56, 2.15, 28, 1, true));
  const glassDomeMesh = new THREE.Mesh(glassDomeGeo, opticalGlassMat);
  glassDomeMesh.position.y = 2.1;
  glassDomeMesh.renderOrder = 4;
  vaultGroup.add(glassDomeMesh);
  coreExplodeParts.push({ obj: glassDomeMesh, baseY: 2.1, offsetY: 1.9 });

  // Part 7: Upper armored cap & crown ring (LatheGeometry + Hex cap)
  const capGroup = new THREE.Group();
  capGroup.position.y = 3.25;
  const capHexGeo = trackGeo(
    new THREE.ExtrudeGeometry(createHexShape(1.82), {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 2,
    })
  );
  capHexGeo.rotateX(-Math.PI / 2);
  const capHex = new THREE.Mesh(capHexGeo, brushedSteelMat);
  capHex.castShadow = true;
  const crownSpireGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.65, 0.72, 16));
  const crownSpire = new THREE.Mesh(crownSpireGeo, darkSlateMat);
  crownSpire.position.y = 0.56;
  const beaconGeo = trackGeo(new THREE.TorusGeometry(0.75, 0.055, 12, 32));
  beaconGeo.rotateX(Math.PI / 2);
  const beaconMesh = new THREE.Mesh(beaconGeo, rotorGlowMat);
  beaconMesh.position.y = 0.36;
  capGroup.add(capHex, crownSpire, beaconMesh);
  vaultGroup.add(capGroup);
  coreExplodeParts.push({ obj: capGroup, baseY: 3.25, offsetY: 2.65 });

  scene.add(vaultGroup);

  // =========================================================================
  // 2. 8 PIPELINE GATE PORTALS (Each a 7-part grounded THREE.Group)
  // =========================================================================
  const ringRadius = 6.5;
  const portalBaseGeo = trackGeo(new THREE.BoxGeometry(1.9, 0.22, 0.9));
  const pylonGeo = trackGeo(new THREE.BoxGeometry(0.24, 2.35, 0.34));
  const archTopGeo = trackGeo(new THREE.BoxGeometry(1.96, 0.28, 0.42));
  const barrierPaneGeo = trackGeo(new THREE.PlaneGeometry(1.36, 2.02));
  const trimBarGeo = trackGeo(new THREE.BoxGeometry(1.52, 0.09, 0.1));
  const hitProxyGeo = trackGeo(new THREE.BoxGeometry(2.1, 2.7, 1.1));
  const invisibleHitMat = trackMat(new THREE.MeshBasicMaterial({ visible: false }));

  const stages: PipelineStageMeta[] = [];

  for (const def of PIPELINE_STAGES_3D) {
    const px = Math.cos(def.angleRad) * ringRadius;
    const pz = Math.sin(def.angleRad) * ringRadius;
    const pos = new THREE.Vector3(px, 0, pz);
    stages.push({ ...def, position: pos });

    const portal = new THREE.Group();
    portal.position.copy(pos);
    // Align portal tangent to the pipeline circle
    portal.rotation.y = -def.angleRad;
    addContactShadow(portal, 1.35);

    const base = new THREE.Mesh(portalBaseGeo, darkSlateMat);
    base.position.y = 0.11;
    base.castShadow = true;
    base.receiveShadow = true;
    portal.add(base);

    const leftPylon = new THREE.Mesh(pylonGeo, brushedSteelMat);
    leftPylon.position.set(-0.74, 1.39, 0);
    leftPylon.castShadow = true;
    portal.add(leftPylon);

    const rightPylon = new THREE.Mesh(pylonGeo, brushedSteelMat);
    rightPylon.position.set(0.74, 1.39, 0);
    rightPylon.castShadow = true;
    portal.add(rightPylon);

    const archHeader = new THREE.Mesh(archTopGeo, anodizedBlueMat);
    archHeader.position.set(0, 2.62, 0);
    archHeader.castShadow = true;
    portal.add(archHeader);

    const trimMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.4,
      })
    );
    portalTrimMaterials.push(trimMat);

    const trimBar = new THREE.Mesh(trimBarGeo, trimMat);
    trimBar.position.set(0, 2.46, 0.21);
    portal.add(trimBar);

    const trimBarBack = new THREE.Mesh(trimBarGeo, trimMat);
    trimBarBack.position.set(0, 2.46, -0.21);
    portal.add(trimBarBack);

    const barrierPane = new THREE.Mesh(barrierPaneGeo, portalGlassMat);
    barrierPane.position.set(0, 1.34, 0);
    barrierPane.renderOrder = 3;
    portal.add(barrierPane);

    // Lightweight proxy hit box for fast raycasting
    const hitProxy = new THREE.Mesh(hitProxyGeo, invisibleHitMat);
    hitProxy.position.set(0, 1.35, 0);
    hitProxy.userData.stageIndex = def.index;
    portal.add(hitProxy);
    interactables.push(hitProxy);

    scene.add(portal);
  }

  // =========================================================================
  // 3. AGENT KIT TERMINAL (Composite 6-part group at ingress x=-5.6, z=-8.4)
  // =========================================================================
  const kitGroup = new THREE.Group();
  kitGroup.position.set(-5.6, 0, -8.4);
  kitGroup.rotation.y = Math.PI * 0.22;
  addContactShadow(kitGroup, 1.8);

  const kitPlinth = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(1.15, 1.35, 0.28, 12)),
    darkSlateMat
  );
  kitPlinth.position.y = 0.14;
  kitPlinth.castShadow = true;
  const kitColumn = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.32, 0.42, 1.45, 16)),
    brushedSteelMat
  );
  kitColumn.position.y = 0.98;
  kitColumn.castShadow = true;
  const kitHead = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.45, 0.85, 0.36)),
    anodizedBlueMat
  );
  kitHead.position.set(0, 1.88, 0.08);
  kitHead.rotation.x = -0.18;
  kitHead.castShadow = true;
  const kitVisor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(1.24, 0.56, 0.06)),
    rotorGlowMat
  );
  kitVisor.position.set(0, 1.88, 0.26);
  kitVisor.rotation.x = -0.18;
  const kitAntenna = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.03, 0.06, 0.7, 10)),
    copperAccentMat
  );
  kitAntenna.position.set(0.55, 2.55, -0.05);
  kitGroup.add(kitPlinth, kitColumn, kitHead, kitVisor, kitAntenna);
  scene.add(kitGroup);

  // =========================================================================
  // 4. UPSTREAM ACME SERVER RACK CLUSTER (Composite 8-part group at egress)
  // =========================================================================
  const rackCluster = new THREE.Group();
  rackCluster.position.set(-5.6, 0, 8.4);
  rackCluster.rotation.y = -Math.PI * 0.22;
  addContactShadow(rackCluster, 2.5);

  const rackDeck = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.8, 0.22, 1.7)),
    darkSlateMat
  );
  rackDeck.position.y = 0.11;
  rackDeck.receiveShadow = true;
  rackCluster.add(rackDeck);

  const cabinetGeo = trackGeo(new THREE.BoxGeometry(1.05, 2.7, 1.15));
  const ledStripGeo = trackGeo(new THREE.BoxGeometry(0.75, 0.06, 0.06));
  const emeraldLedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x059669,
      emissiveIntensity: 1.2,
      roughness: 0.25,
    })
  );

  for (let i = -1; i <= 1; i++) {
    const cab = new THREE.Mesh(cabinetGeo, i === 0 ? anodizedBlueMat : darkSlateMat);
    cab.position.set(i * 1.22, 1.56, 0);
    cab.castShadow = true;
    cab.receiveShadow = true;
    rackCluster.add(cab);

    const ledTop = new THREE.Mesh(ledStripGeo, emeraldLedMat);
    ledTop.position.set(i * 1.22, 2.45, 0.58);
    const ledMid = new THREE.Mesh(ledStripGeo, copperAccentMat);
    ledMid.position.set(i * 1.22, 1.85, 0.58);
    rackCluster.add(ledTop, ledMid);
  }
  const topManifold = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.4, 0.24, 0.72)),
    brushedSteelMat
  );
  topManifold.position.set(0, 3.03, 0);
  topManifold.castShadow = true;
  rackCluster.add(topManifold);
  scene.add(rackCluster);

  // =========================================================================
  // 5. FIBER OPTIC CONDUIT TUBES (TubeGeometry connecting Kit -> Ring -> Rack)
  // =========================================================================
  const curvePoints: THREE.Vector3[] = [
    new THREE.Vector3(-5.2, 1.35, -7.8),
    ...stages.map((s) => new THREE.Vector3(s.position.x, 1.35, s.position.z)),
    new THREE.Vector3(-5.2, 1.35, 7.8),
  ];
  const packetCurve = new THREE.CatmullRomCurve3(curvePoints, false, 'catmullrom', 0.35);

  const conduitGeo = trackGeo(new THREE.TubeGeometry(packetCurve, 96, 0.065, 10, false));
  const conduitMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0369a1,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.7,
    })
  );
  const conduitMesh = new THREE.Mesh(conduitGeo, conduitMat);
  scene.add(conduitMesh);

  // Radial power feed conduits from each portal floor base into Central Core Vault
  for (const s of stages) {
    const spokeCurve = new THREE.LineCurve3(
      new THREE.Vector3(s.position.x * 0.88, 0.08, s.position.z * 0.88),
      new THREE.Vector3(s.position.x * 0.38, 0.08, s.position.z * 0.38)
    );
    const spokeGeo = trackGeo(new THREE.TubeGeometry(spokeCurve, 4, 0.045, 6, false));
    const spoke = new THREE.Mesh(spokeGeo, copperAccentMat);
    scene.add(spoke);
  }

  // =========================================================================
  // 6. INSTANCED PERIMETER SECURITY BOLLARDS (InstancedMesh > 20 items)
  // =========================================================================
  const bollardCount = 36;
  const bollardGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.16, 0.95, 10));
  const bollardMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.65,
    })
  );
  const bollardInstanced = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardCount);
  bollardInstanced.castShadow = !isSoftwareGl;
  bollardInstanced.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < bollardCount; i++) {
    const a = (i / bollardCount) * Math.PI * 2;
    const r = 12.2 + (i % 2) * 0.35;
    const scaleY = 0.88 + ((i * 19) % 10) * 0.028;
    dummy.position.set(Math.cos(a) * r, (0.95 * scaleY) / 2, Math.sin(a) * r);
    dummy.scale.set(1, scaleY, 1);
    dummy.rotation.y = a;
    dummy.updateMatrix();
    bollardInstanced.setMatrixAt(i, dummy.matrix);

    tint.setHSL(0.58 + (i % 3) * 0.015, 0.28, 0.34 + (i % 4) * 0.04);
    bollardInstanced.setColorAt(i, tint);
  }
  bollardInstanced.instanceMatrix.needsUpdate = true;
  if (bollardInstanced.instanceColor) bollardInstanced.instanceColor.needsUpdate = true;
  bollardInstanced.computeBoundingSphere();
  scene.add(bollardInstanced);

  // =========================================================================
  // 7. ANIMATED MCP REQUEST PACKET (Composite 3-part beacon traveling conduit)
  // =========================================================================
  const packetMesh = new THREE.Group();
  const packetCoreMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.8,
      roughness: 0.18,
      metalness: 0.3,
    })
  );
  const packetCore = new THREE.Mesh(
    trackGeo(new THREE.OctahedronGeometry(0.26, 0)),
    packetCoreMat
  );
  const packetShell = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.38, 0.04, 10, 24)),
    copperAccentMat
  );
  const packetShell2 = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(0.38, 0.04, 10, 24)),
    brushedSteelMat
  );
  packetShell2.rotation.x = Math.PI / 2;
  packetMesh.add(packetCore, packetShell, packetShell2);
  scene.add(packetMesh);

  return {
    stages,
    interactables,
    portalTrimMaterials,
    coreExplodeParts,
    coreRotor,
    packetMesh,
    packetCoreMat,
    packetCurve,
    disposables: { geometries, materials, textures },
  };
}
