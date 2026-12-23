// Pithia hero — the blurred ring of papers behind the homepage header.
//
// Loads the numbered models, squares each one up, spaces them round a ring with
// the camera in the middle, and draws only the ones in front of the camera.
//
// Auto-detected per model, then overridable per file in HERO_OBJECT_FIXES:
//   1. which way the printed cover faces        (outside vs inside)
//   2. whether the print is on the inner skin   (inside-out cover panel)
//   3. whether the artwork is mirrored          (UV winding vs that outside)
//   4. roll                                     (in-plane rotation)

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  HERO_OBJECT_FIXES,
  HERO_OBJECT_ROTATION,
  HERO_OBJECT_SIZE_CM,
  HERO_ORBIT,
  HERO_ORBIT_STACKED,
  HERO_RENDER,
  HERO_RING_MIN,
  FLAGS,
  heroObjectUrls,
} from '$lib/hero-objects.js';
import { createPace } from '$lib/pace.js';

const INTRO_DURATION = 1500;
const DEV = import.meta.env.DEV;
const MAX_TRIS_SCANNED = 200000;

function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

function fmt(v) {
  return `(${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)})`;
}

/** Filename without directory or ?v= cache token. */
function fileNameOf(url) {
  const path = url.split('?')[0];
  return path.slice(path.lastIndexOf('/') + 1);
}

function extensionOf(url) {
  const name = fileNameOf(url);
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot).toLowerCase();
}

function hasMesh(object) {
  let found = false;
  object.traverse((child) => {
    if (child.isMesh) found = true;
  });
  return found;
}

function stripCamerasAndLights(root) {
  const remove = [];
  root.traverse((child) => {
    if (child.isCamera || child.isLight) remove.push(child);
  });
  for (const child of remove) child.parent?.remove(child);
}

function materialsOf(mesh) {
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

// ---------------------------------------------------------------------------
// Geometry utilities
// ---------------------------------------------------------------------------

function flipWinding(geometry) {
  const index = geometry.index;
  if (index) {
    const a = index.array;
    for (let i = 0; i + 2 < a.length; i += 3) {
      const t = a[i];
      a[i] = a[i + 2];
      a[i + 2] = t;
    }
    index.needsUpdate = true;
    return;
  }
  for (const name of Object.keys(geometry.attributes)) {
    const attr = geometry.attributes[name];
    const size = attr.itemSize;
    const arr = attr.array;
    for (let i = 0; i + 2 < attr.count; i += 3) {
      for (let k = 0; k < size; k++) {
        const t = arr[i * size + k];
        arr[i * size + k] = arr[(i + 2) * size + k];
        arr[(i + 2) * size + k] = t;
      }
    }
    attr.needsUpdate = true;
  }
}

/**
 * Flattens the node hierarchy into meshes with transforms baked into cloned
 * geometry. Kills nested rotations, negative scale and the Z-up root in one
 * pass, so everything downstream can just read vertex positions.
 */
function bakeTransforms(root) {
  root.updateMatrixWorld(true);

  const source = [];
  root.traverse((child) => {
    if (child.isMesh && child.geometry) source.push(child);
  });

  const baked = new THREE.Group();
  for (const mesh of source) {
    const geometry = mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrixWorld);
    if (mesh.matrixWorld.determinant() < 0) flipWinding(geometry);
    geometry.computeBoundingBox();

    const flat = new THREE.Mesh(geometry, mesh.material);
    flat.name = mesh.name;
    baked.add(flat);
  }
  return baked;
}

function reflectGeometry(geometry, normal, offset) {
  const position = geometry.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    v.addScaledVector(normal, 2 * (offset - v.dot(normal)));
    position.setXYZ(i, v.x, v.y, v.z);
  }
  position.needsUpdate = true;

  const normals = geometry.attributes.normal;
  if (normals) {
    for (let i = 0; i < normals.count; i++) {
      v.fromBufferAttribute(normals, i);
      v.addScaledVector(normal, -2 * v.dot(normal));
      normals.setXYZ(i, v.x, v.y, v.z);
    }
    normals.needsUpdate = true;
  }

  flipWinding(geometry);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

// ---------------------------------------------------------------------------
// Finding the printed cover
// ---------------------------------------------------------------------------

function findPrintedFace(root) {
  root.updateMatrixWorld(true);

  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const pC = new THREE.Vector3();
  const uvA = new THREE.Vector2();
  const uvB = new THREE.Vector2();
  const uvC = new THREE.Vector2();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const scratch = new THREE.Vector3();

  let best = null;

  root.traverse((child) => {
    if (!child.isMesh) return;
    if (!materialsOf(child).some((m) => m && m.map)) return;

    const geometry = child.geometry;
    const position = geometry?.attributes?.position;
    const uv = geometry?.attributes?.uv;
    if (!position || !uv) return;

    const index = geometry.index;
    const count = index ? index.count : position.count;
    if (count / 3 > MAX_TRIS_SCANNED) return;

    for (let t = 0; t + 2 < count; t += 3) {
      const i0 = index ? index.getX(t) : t;
      const i1 = index ? index.getX(t + 1) : t + 1;
      const i2 = index ? index.getX(t + 2) : t + 2;

      uvA.fromBufferAttribute(uv, i0);
      uvB.fromBufferAttribute(uv, i1);
      uvC.fromBufferAttribute(uv, i2);

      const d1x = uvB.x - uvA.x;
      const d1y = uvB.y - uvA.y;
      const d2x = uvC.x - uvA.x;
      const d2y = uvC.y - uvA.y;

      const det = d1x * d2y - d1y * d2x;
      const uvArea = Math.abs(det) * 0.5;

      // A face that only samples a flat colour patch has a tiny UV footprint,
      // so this reliably ignores edges, backs and paper stacks.
      if (uvArea < 1e-7) continue;
      if (best && uvArea <= best.uvArea) continue;

      pA.fromBufferAttribute(position, i0).applyMatrix4(child.matrixWorld);
      pB.fromBufferAttribute(position, i1).applyMatrix4(child.matrixWorld);
      pC.fromBufferAttribute(position, i2).applyMatrix4(child.matrixWorld);

      e1.subVectors(pB, pA);
      e2.subVectors(pC, pA);
      if (scratch.crossVectors(e1, e2).lengthSq() < 1e-12) continue;

      // glTF images are top-down, so the image's "up" is decreasing v.
      const right = new THREE.Vector3()
        .addScaledVector(e1, d2y / det)
        .addScaledVector(e2, -d1y / det);
      const dv = new THREE.Vector3()
        .addScaledVector(e1, -d2x / det)
        .addScaledVector(e2, d1x / det);
      if (right.lengthSq() < 1e-12 || dv.lengthSq() < 1e-12) continue;

      right.normalize();
      const up = dv.negate();
      up.addScaledVector(right, -up.dot(right));
      if (up.lengthSq() < 1e-12) continue;
      up.normalize();

      best = {
        uvArea,
        mesh: child,
        right,
        up,
        front: new THREE.Vector3().crossVectors(right, up).normalize(),
        centroid: new THREE.Vector3().add(pA).add(pB).add(pC).multiplyScalar(1 / 3),
      };
    }
  });

  return best;
}

function projectionStats(root, axis) {
  const v = new THREE.Vector3();
  let sum = 0;
  let count = 0;
  let min = Infinity;
  let max = -Infinity;

  root.traverse((child) => {
    const position = child.isMesh ? child.geometry?.attributes?.position : null;
    if (!position) return;
    for (let i = 0; i < position.count; i++) {
      const d = v.fromBufferAttribute(position, i).dot(axis);
      sum += d;
      count++;
      if (d < min) min = d;
      if (d > max) max = d;
    }
  });

  return count ? { mean: sum / count, min, max, span: max - min } : null;
}

function flipTextureU(root) {
  const maps = new Set();
  root.traverse((child) => {
    if (!child.isMesh) return;
    for (const mat of materialsOf(child)) {
      if (mat?.map) maps.add(mat.map);
    }
  });
  for (const map of maps) {
    map.wrapS = THREE.RepeatWrapping;
    map.repeat.x = -1;
    map.offset.x = 1;
    map.needsUpdate = true;
  }
}

/**
 * Decides how the model should sit, repairs it in place, and returns the
 * rotation that puts the artwork square to +Z reading left-to-right.
 */
function normalizeHeroModel(root, file) {
  const face = findPrintedFace(root);
  if (!face) {
    if (DEV) console.warn(`[hero] ${file}: no textured face found — orientation left as authored.`);
    return null;
  }

  const fix = HERO_OBJECT_FIXES[file] ?? {};

  // 1. Which side of the booklet is the outside? The print sits on the far
  //    side of the body from the paper stack.
  const body = projectionStats(root, face.front);
  const separation = body ? face.centroid.dot(face.front) - body.mean : 0;
  const confident = Boolean(body) && Math.abs(separation) > body.span * 0.02;

  let flipOutward = confident && separation < 0;
  if (fix.flipOutward) flipOutward = !flipOutward;

  const outward = face.front.clone();
  if (flipOutward) outward.negate();

  // 2. Is the print on the inner skin of its own panel? Then the panel was
  //    mirrored in Blender — reflect it back so the artwork is outside.
  const panel = projectionStats(face.mesh, outward);
  let reflectPanel = false;
  if (panel) {
    const mid = (panel.min + panel.max) / 2;
    reflectPanel = face.centroid.dot(outward) < mid - panel.span * 0.01;
    if (fix.reflectPanel) reflectPanel = !reflectPanel;
    if (reflectPanel) reflectGeometry(face.mesh.geometry, outward, mid);
  }

  // 3. If the artwork only reads from the inside, mirror it across u. That
  //    leaves the image's "up" alone, so it stays the roll reference.
  let mirrorTexture = flipOutward;
  if (fix.mirrorTexture) mirrorTexture = !mirrorTexture;
  if (mirrorTexture) flipTextureU(root);

  // 4. Roll in the plane of the artwork.
  const up = face.up.clone();
  up.addScaledVector(outward, -up.dot(outward));
  if (up.lengthSq() < 1e-12) return null;
  up.normalize();

  const roll = Number(fix.roll) || 0;
  if (roll) {
    up.applyQuaternion(new THREE.Quaternion().setFromAxisAngle(outward, degToRad(roll)));
  }

  const right = new THREE.Vector3().crossVectors(up, outward);
  const basis = new THREE.Matrix4().makeBasis(right, up, outward).transpose();

  if (DEV) {
    console.info(
      `[hero] ${file}: cover "${face.mesh.name || 'unnamed'}" outward ${fmt(outward)}` +
        ` · flipOutward=${flipOutward} reflectPanel=${reflectPanel}` +
        ` mirrorTexture=${mirrorTexture} roll=${roll}` +
        `${confident ? '' : ' · WEAK outward signal, set flipOutward by hand if wrong'}`,
    );
  }

  return new THREE.Quaternion().setFromRotationMatrix(basis);
}

function dedupeOverlappingCopies(root) {
  const children = [...root.children];
  if (children.length < 2) return 0;

  const kept = [];
  let removed = 0;
  const size = new THREE.Vector3();

  for (const child of children) {
    const counts = [];
    child.traverse((node) => {
      const n = node.isMesh ? node.geometry?.attributes?.position?.count : null;
      if (n) counts.push(n);
    });
    if (counts.length === 0) continue;
    counts.sort((a, b) => a - b);

    const signature = counts.join(',');
    const box = new THREE.Box3().setFromObject(child);
    if (box.isEmpty()) continue;

    box.getSize(size);
    const tolerance = Math.max(size.length() * 0.02, 1e-5);

    const duplicate = kept.find(
      (k) =>
        k.signature === signature &&
        k.box.min.distanceTo(box.min) < tolerance &&
        k.box.max.distanceTo(box.max) < tolerance,
    );

    if (duplicate) {
      root.remove(child);
      removed++;
    } else {
      kept.push({ signature, box });
    }
  }

  if (removed > 0 && DEV) {
    console.warn(`[hero] removed ${removed} duplicate copy(ies) stacked in the same spot.`);
  }
  return removed;
}

// ---------------------------------------------------------------------------

function fitHeroModel(object, file) {
  const aligned = new THREE.Group();
  aligned.add(object);
  if (FLAGS.autoAlignArtwork) {
    const quaternion = normalizeHeroModel(object, file);
    if (quaternion) aligned.quaternion.copy(quaternion);
  }

  const centred = new THREE.Group();
  centred.add(aligned);

  const box = new THREE.Box3().setFromObject(centred);
  if (box.isEmpty()) return centred;

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();

  box.getCenter(center);
  aligned.position.sub(center);

  box.setFromObject(centred).getSize(size);
  centred.scale.setScalar(HERO_OBJECT_SIZE_CM.width / Math.max(size.x, 1e-4));

  const model = new THREE.Group();
  model.add(centred);
  model.rotation.set(
    degToRad(HERO_OBJECT_ROTATION.x),
    degToRad(HERO_OBJECT_ROTATION.y),
    degToRad(HERO_OBJECT_ROTATION.z),
    'XYZ',
  );

  box.setFromObject(model).getCenter(center);
  model.position.sub(center);

  return model;
}

// ---------------------------------------------------------------------------
// Loading
// ---------------------------------------------------------------------------

async function loadGltf(url) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const model = gltf.scene;
  stripCamerasAndLights(model);
  if (FLAGS.dedupeCopies) dedupeOverlappingCopies(model);
  return bakeTransforms(model);
}

async function loadObj(url) {
  const [{ OBJLoader }, { MTLLoader }] = await Promise.all([
    import('three/addons/loaders/OBJLoader.js'),
    import('three/addons/loaders/MTLLoader.js'),
  ]);
  const loader = new OBJLoader();
  try {
    const materials = await new MTLLoader()
      .setPath(url.slice(0, url.lastIndexOf('/') + 1))
      .loadAsync(fileNameOf(url).replace(/\.obj$/i, '.mtl'));
    materials.preload();
    loader.setMaterials(materials);
  } catch {
    // optional .mtl
  }
  return bakeTransforms(await loader.loadAsync(url));
}

/** The papers are small and blurred on screen: big artwork only costs memory. */
function shrinkTexture(map) {
  const image = map.image;
  const limit = HERO_RENDER.textureWidth;
  if (!image?.width || image.width <= limit) return;

  const canvas = document.createElement('canvas');
  canvas.width = limit;
  canvas.height = Math.max(1, Math.round((image.height * limit) / image.width));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  map.image = canvas;
  map.needsUpdate = true;
  image.close?.();
}

/** Each stretch of triangles in a mesh together with the material it uses. */
function partsOf(mesh) {
  const total = (mesh.geometry.index ?? mesh.geometry.attributes.position).count;
  if (!Array.isArray(mesh.material)) return [{ material: mesh.material, start: 0, count: total }];
  return mesh.geometry.groups.map((g) => ({
    material: mesh.material[g.materialIndex],
    start: g.start,
    count: Math.min(g.count, total - g.start),
  }));
}

/**
 * Turns a fitted model into one mesh per piece of artwork, so a paper costs one
 * draw call. Flat-coloured parts (edges, paper stack) travel along as vertex
 * colours.
 */
function toDrawable(model) {
  model.updateMatrixWorld(true);

  const batches = new Map();
  const batchFor = (map) => {
    if (!batches.has(map)) batches.set(map, { position: [], normal: [], uv: [], tint: [] });
    return batches.get(map);
  };
  const plain = [];

  model.traverse((child) => {
    if (!child.isMesh) return;
    if (!child.geometry.attributes.normal) child.geometry.computeVertexNormals();
    for (const part of partsOf(child)) {
      if (part.material?.map) addPart(batchFor(part.material.map), child, part);
      else plain.push([child, part]);
    }
  });

  const first = batches.keys().next().value ?? null;
  for (const [child, part] of plain) addPart(batchFor(first), child, part);

  const drawable = new THREE.Group();
  for (const [map, batch] of batches) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(batch.normal, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uv, 2));
    geometry.setAttribute('tint', new THREE.Float32BufferAttribute(batch.tint, 4));
    if (map) {
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      map.needsUpdate = true;
    }
    drawable.add(new THREE.Mesh(geometry, createPaperMaterial(map)));
  }
  return drawable;
}

function addPart(batch, mesh, { material, start, count }) {
  const { position, normal, uv } = mesh.geometry.attributes;
  const index = mesh.geometry.index;
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const map = material?.map ?? null;
  const color = material?.color ?? new THREE.Color(0xd4c4b4);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const t = new THREE.Vector2();
  map?.updateMatrix();

  for (let i = start; i < start + count; i++) {
    const v = index ? index.getX(i) : i;
    p.fromBufferAttribute(position, v).applyMatrix4(mesh.matrixWorld);
    n.fromBufferAttribute(normal, v).applyMatrix3(normalMatrix).normalize();
    if (uv) t.fromBufferAttribute(uv, v);
    if (map) t.applyMatrix3(map.matrix);
    batch.position.push(p.x, p.y, p.z);
    batch.normal.push(n.x, n.y, n.z);
    batch.uv.push(t.x, t.y);
    batch.tint.push(color.r, color.g, color.b, map ? 1 : 0);
  }
}

/** Returns a paper ready to draw, or null if the file can't be used. */
async function loadPaper(url) {
  const file = fileNameOf(url);
  try {
    const model = extensionOf(url) === '.obj' ? await loadObj(url) : await loadGltf(url);
    if (!hasMesh(model)) throw new Error('No meshes in file');
    model.traverse((child) => {
      if (!child.isMesh) return;
      for (const mat of materialsOf(child)) if (mat?.map) shrinkTexture(mat.map);
    });
    return toDrawable(fitHeroModel(model, file));
  } catch (err) {
    if (DEV) console.warn(`[hero] ${file} — not usable`, err);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------

const PAPER_VERTEX = /* glsl */ `
  attribute vec4 tint; // rgb: flat colour · a: 1 where the artwork goes
  varying vec4 vTint;
  varying vec2 vUv;
  varying vec3 vNormal;

  void main() {
    vTint = tint;
    vUv = uv;
    vNormal = mat3(modelMatrix) * normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * Soft ambient light, one sun, the ACES film curve, sRGB out. Written out here
 * instead of using three's standard material: it compiles in a fraction of the
 * time on phones, and the result can be blurred without changing its colours.
 */
const PAPER_FRAGMENT = /* glsl */ `
  uniform sampler2D artwork;
  varying vec4 vTint;
  varying vec2 vUv;
  varying vec3 vNormal;

  const vec3 SUN = vec3(0.53452, 0.80178, 0.26726); // normalize(20, 30, 10)
  const float AMBIENT = 0.6;
  const float SUNLIGHT = 1.55;

  const mat3 ACES_IN = mat3(
    0.59719, 0.07600, 0.02840,
    0.35458, 0.90834, 0.13383,
    0.04823, 0.01566, 0.83777
  );
  const mat3 ACES_OUT = mat3(
     1.60475, -0.10208, -0.00327,
    -0.53108,  1.10813, -0.07276,
    -0.07367, -0.00605,  1.07602
  );

  vec3 film(vec3 c) {
    c = ACES_IN * (c / 0.6);
    c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.4329510) + 0.238081);
    return clamp(ACES_OUT * c, 0.0, 1.0);
  }

  vec3 toSRGB(vec3 c) {
    return mix(1.055 * pow(c, vec3(0.41666)) - 0.055, c * 12.92, step(c, vec3(0.0031308)));
  }

  void main() {
    vec3 n = normalize(gl_FrontFacing ? vNormal : -vNormal);
    vec3 albedo = mix(vTint.rgb, texture2D(artwork, vUv).rgb, vTint.a);
    float light = AMBIENT + SUNLIGHT * max(dot(n, SUN), 0.0);
    gl_FragColor = vec4(toSRGB(film(albedo * light / 3.14159265)), 1.0);
  }
`;

function createPaperMaterial(map) {
  return new THREE.ShaderMaterial({
    vertexShader: PAPER_VERTEX,
    fragmentShader: PAPER_FRAGMENT,
    uniforms: { artwork: { value: map } },
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

/** One direction of a Gaussian blur: nine pixels folded into five reads. */
const BLUR_FRAGMENT = /* glsl */ `
  uniform sampler2D frame;
  uniform vec2 direction;
  uniform vec3 weights;
  uniform vec2 offsets;
  varying vec2 vUv;

  void main() {
    vec4 sum = texture2D(frame, vUv) * weights.x;
    sum += (texture2D(frame, vUv + direction * offsets.x) + texture2D(frame, vUv - direction * offsets.x)) * weights.y;
    sum += (texture2D(frame, vUv + direction * offsets.y) + texture2D(frame, vUv - direction * offsets.y)) * weights.z;
    gl_FragColor = sum;
  }
`;

function createBlurMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: BLUR_FRAGMENT,
    uniforms: {
      frame: { value: null },
      direction: { value: new THREE.Vector2() },
      weights: { value: new THREE.Vector3() },
      offsets: { value: new THREE.Vector2() },
    },
    blending: THREE.NoBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

function setBlurRadius(material, sigma) {
  const g = [0, 1, 2, 3, 4].map((x) => Math.exp((-x * x) / (2 * sigma * sigma)));
  const total = g[0] + 2 * (g[1] + g[2] + g[3] + g[4]);
  const near = g[1] + g[2];
  const far = g[3] + g[4];
  material.uniforms.weights.value.set(g[0] / total, near / total, far / total);
  material.uniforms.offsets.value.set((g[1] + 2 * g[2]) / near, (3 * g[3] + 4 * g[4]) / far);
}

/** Draws the scene small, softens it across and then down, onto the canvas. */
function createSoftFocus(renderer) {
  const sharp = new THREE.WebGLRenderTarget(1, 1, { samples: 4 });
  const half = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const across = createBlurMaterial();
  const down = createBlurMaterial();
  across.uniforms.frame.value = sharp.texture;
  down.uniforms.frame.value = half.texture;

  // A single triangle that covers the whole picture.
  const cover = new THREE.BufferGeometry();
  cover.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const sheet = new THREE.Mesh(cover, across);
  sheet.frustumCulled = false;
  const sheetScene = new THREE.Scene();
  sheetScene.add(sheet);
  const sheetCamera = new THREE.Camera();

  const pass = (material, target) => {
    sheet.material = material;
    renderer.setRenderTarget(target);
    renderer.render(sheetScene, sheetCamera);
  };

  return {
    resize(width, height, { scale, samples }) {
      const w = Math.max(1, Math.round(width * scale));
      const h = Math.max(1, Math.round(height * scale));
      renderer.setSize(w, h, false);
      if (sharp.samples !== samples) {
        sharp.dispose();
        sharp.samples = samples;
      }
      sharp.setSize(w, h);
      half.setSize(w, h);
      across.uniforms.direction.value.set(1 / w, 0);
      down.uniforms.direction.value.set(0, 1 / h);
      for (const material of [across, down]) setBlurRadius(material, HERO_RENDER.blur * scale);
    },
    render(scene, camera) {
      renderer.setRenderTarget(sharp);
      renderer.render(scene, camera);
      pass(across, half);
      pass(down, null);
    },
    dispose() {
      sharp.dispose();
      half.dispose();
      across.dispose();
      down.dispose();
      cover.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// The ring
// ---------------------------------------------------------------------------

/**
 * One paper per ring slot, cycling through the models in order.
 *
 * The count is rounded up to a whole number of passes through the list, so
 * each model appears the same number of times and its copies land evenly
 * spaced — with 8 models and 16 slots, a pack and its duplicate are on
 * opposite sides of the ring and never on screen together.
 */
function buildRing(papers) {
  const target = Math.max(HERO_RING_MIN, papers.length, Number(HERO_ORBIT.density) || 0);
  const count = Math.ceil(target / papers.length) * papers.length;
  const radius = ringRadius(count);

  return Array.from({ length: count }, (_, i) => {
    const heroRadius = radius + Math.sin(i * 3.17) * HERO_ORBIT.variance;
    const heroY = Math.cos(i * 2.39) * HERO_ORBIT.heightY;
    return {
      // Copies share geometry, artwork and shader with the original.
      mesh: i < papers.length ? papers[i] : papers[i % papers.length].clone(),
      baseAngle: (i / count) * Math.PI * 2,
      heroRadius,
      heroY,
      visionRadius: heroRadius + 10 + Math.random() * 12,
      visionY: heroY * 2.0 + (Math.random() - 0.5) * 30,
      visionRotX: (Math.random() - 0.5) * Math.PI,
      visionRotZ: (Math.random() - 0.5) * Math.PI,
    };
  });
}

/** Only widens if papers would otherwise start overlapping. */
function ringRadius(count) {
  if (!HERO_ORBIT.autoWiden) return HERO_ORBIT.radius;
  const needed = (count * HERO_OBJECT_SIZE_CM.width) / (2 * Math.PI);
  const radius = Math.max(HERO_ORBIT.radius, needed);
  if (DEV && radius > HERO_ORBIT.radius) {
    console.info(`[hero] widened orbit ${HERO_ORBIT.radius} → ${radius.toFixed(1)} for ${count} objects`);
  }
  return radius;
}

/** Largest distance from a paper's centre to one of its corners. */
function paperReach(papers) {
  const box = new THREE.Box3();
  return Math.max(...papers.map((paper) => {
    box.setFromObject(paper);
    return Math.max(box.min.length(), box.max.length());
  }));
}

/**
 * Starts the header. Aborting `signal` stops it at any point — also halfway
 * through loading — and gives the graphics memory back.
 *
 * @param {HTMLElement} container
 * @param {{ base?: string, signal: AbortSignal }} options
 */
export async function initThreeHero(container, { base = '', signal }) {
  const papers = (await Promise.all(heroObjectUrls(base).map(loadPaper))).filter(Boolean);

  const freePapers = () => {
    for (const paper of papers) {
      for (const mesh of paper.children) {
        mesh.geometry.dispose();
        mesh.material.uniforms.artwork.value?.dispose();
        mesh.material.dispose();
      }
    }
  };
  if (signal.aborted || papers.length === 0) return freePapers();

  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: false, // edges are smoothed in createSoftFocus, on the small picture
    depth: false,
    powerPreference: 'low-power',
  });
  const softFocus = createSoftFocus(renderer);
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  const frustum = new THREE.Frustum();
  const sphere = new THREE.Sphere(new THREE.Vector3(), paperReach(papers));

  const ring = FLAGS.lineUp ? [] : buildRing(papers);
  for (const { mesh } of ring) scene.add(mesh);

  // Hand every picture to the GPU now, while the layer is still invisible, so
  // nothing stutters later when a new paper drifts into view.
  for (const paper of papers) {
    for (const mesh of paper.children) {
      const map = mesh.material.uniforms.artwork.value;
      if (map) renderer.initTexture(map);
    }
  }

  const { levels } = HERO_RENDER;
  const pace = createPace('hero', levels.length, () => resize());
  const settings = () => levels[Math.min(pace.level, levels.length - 1)];

  let fade = HERO_ORBIT.fade;
  let orbit = 0;
  let progress = 0; // 0 at the top of the page, 1 once the header has scrolled away
  let targetProgress = 0;
  let introStart = 0;
  let shown = -1;
  let frameId = 0;
  let lastFrame = 0;
  let lastDraw = 0;

  const eHero = new THREE.Euler();
  const eVision = new THREE.Euler();
  const qHero = new THREE.Quaternion();
  const qVision = new THREE.Quaternion();
  const { lerp } = THREE.MathUtils;

  /**
   * Moves the papers, and switches off the ones the camera can't see.
   * `spread` goes from 0 (tidy ring) to 1 (scattered as the page scrolls away).
   */
  function placeRing(spread) {
    for (const paper of ring) {
      const angle = paper.baseAngle + orbit;
      const radius = lerp(paper.heroRadius, paper.visionRadius, spread);
      const { mesh } = paper;
      mesh.position.set(
        Math.cos(angle) * radius,
        lerp(paper.heroY, paper.visionY, spread),
        Math.sin(angle) * radius,
      );

      sphere.center.copy(mesh.position);
      mesh.visible = frustum.intersectsSphere(sphere);
      if (!mesh.visible) continue;

      // Turns the model's +Z toward the camera at the centre of the ring, so
      // every paper shows its cover wherever it is in the orbit.
      const facing = -angle - Math.PI / 2;
      qHero.setFromEuler(eHero.set(0, facing, 0));
      qVision.setFromEuler(eVision.set(paper.visionRotX, facing, paper.visionRotZ));
      mesh.quaternion.slerpQuaternions(qHero, qVision, spread);
    }
  }

  /** Line-up mode: one of each, in a row, facing the camera. */
  function placeLine() {
    const spacing = HERO_OBJECT_SIZE_CM.width * 1.3;
    const halfWidth = (spacing * papers.length) / 2;
    const distance = Math.max(14, (halfWidth / (Math.tan(degToRad(45) / 2) * camera.aspect)) * 1.1);
    papers.forEach((paper, i) => {
      paper.position.set(spacing * (i - (papers.length - 1) / 2), 0, -distance);
      scene.add(paper);
    });
  }

  function draw() {
    if (FLAGS.lineUp) placeLine();
    else placeRing(pace.still ? 0 : progress);
    softFocus.render(scene, camera);
  }

  function resize() {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const { maxWidth, zoom, lift } = HERO_ORBIT_STACKED;
    const stacked = window.innerWidth <= maxWidth;
    fade = stacked ? HERO_ORBIT_STACKED.fade : HERO_ORBIT.fade;
    camera.aspect = width / height;
    camera.zoom = stacked ? zoom : 1;
    camera.setViewOffset(width, height, 0, stacked ? height * lift : 0, width, height);
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    );
    softFocus.resize(width, height, settings());
    draw();
  }

  /** Fades the whole layer. At zero it leaves the page's work entirely. */
  function show(amount) {
    const next = amount < 0.004 ? 0 : Math.round(amount * 250) / 250;
    if (next === shown) return;
    shown = next;
    container.style.opacity = String(next);
    container.style.visibility = next ? 'visible' : 'hidden';
  }

  function frame(now) {
    frameId = requestAnimationFrame(frame);
    const gap = now - lastFrame;
    const dt = Math.min(Math.max(gap, 0), 100) / 1000;
    lastFrame = now;

    pace.frame(gap);

    const scrolling = Math.abs(targetProgress - progress) > 0.0005;
    progress = scrolling ? lerp(targetProgress, progress, Math.pow(0.92, dt * 60)) : targetProgress;
    if (targetProgress === 1 && 1 - progress ** fade < 0.02) progress = 1; // too faint to see

    const intro = introStart ? Math.min(1, (now - introStart) / INTRO_DURATION) : 0;
    show(Math.max(0, intro) * (1 - progress ** fade));

    const gone = progress === 1 && targetProgress === 1;
    const settled = pace.still && intro >= 1 && !scrolling;
    if (gone || settled) {
      // Nothing left to move. Scrolling starts it again.
      cancelAnimationFrame(frameId);
      frameId = 0;
      return;
    }
    if (pace.still) return; // only the fade moves on a device that can't keep up

    orbit += dt * HERO_ORBIT.speed;
    const wait = scrolling ? 1000 / 60 : 1000 / settings().fps;
    if (!pace.ready || now - lastDraw < wait - 4) return;
    lastDraw = now;
    draw();
  }

  function wake() {
    if (frameId || !introStart || signal.aborted) return;
    lastFrame = performance.now();
    frameId = requestAnimationFrame(frame);
  }

  function onScroll() {
    targetProgress = Math.min(Math.max(window.scrollY / (window.innerHeight || 1), 0), 1);
    if (targetProgress < 1 || progress < 1) wake();
  }

  function startIntro() {
    if (introStart) return;
    introStart = performance.now();
    wake();
  }

  const resizer = new ResizeObserver(resize);

  // Phones may take the graphics memory back from a background tab. three.js
  // recovers by itself, but a still picture also has to be drawn again.
  renderer.domElement.addEventListener('webglcontextrestored', draw);

  function stop() {
    cancelAnimationFrame(frameId);
    resizer.disconnect();
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('pithia:three-start', startIntro);
    container.style.opacity = '';
    container.style.visibility = '';
    freePapers();
    softFocus.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  }
  signal.addEventListener('abort', stop, { once: true });

  onScroll();
  progress = targetProgress;
  resize();
  resizer.observe(container);

  if (FLAGS.lineUp) {
    show(1);
    return;
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  if (window.__pithiaThreeStarted) startIntro();
  else window.addEventListener('pithia:three-start', startIntro, { once: true });

  if (DEV) {
    const drawn = ring.filter(({ mesh }) => mesh.visible).length;
    console.info(`[hero] ${papers.length} models, ${ring.length} in the ring, drawing the ${drawn} in view`);
  }
}
