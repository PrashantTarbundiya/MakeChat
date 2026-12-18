import { useEffect, useRef, useState } from 'react';
import {
  Box3,
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  SphereGeometry,
  Timer,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  SRGBColorSpace,
  ACESFilmicToneMapping,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const atoms = {
  H: ['#ffffff', 0.3],
  C: ['#808080', 0.6],
  N: ['#345cff', 0.6],
  O: ['#ff3939', 0.6],
  P: ['#ffa500', 0.8],
  S: ['#ffff00', 0.8],
  Cl: ['#00ff00', 0.5],
  Br: ['#8b0000', 0.5],
  I: ['#9400d3', 0.5],
  F: ['#daa520', 0.5],
  He: ['#00ffff', 0.5],
  Mg: ['#228b22', 0.5],
  Ca: ['#808080', 0.5],
  Fe: ['#ffa500', 0.5],
};
function primitives(data) {
  if (data.type !== 'molecule') return data.shapes;
  const items = data.atoms.map(({ element, pos }) => {
    const [color, radius] = Object.hasOwn(atoms, element) ? atoms[element] : ['#ff00ff', 0.5];
    return { type: 'sphere', color, pos, scale: Array(3).fill(2 * radius) };
  });
  for (const [from, to] of data.bonds || []) {
    const a = new Vector3(...data.atoms[from].pos);
    const b = new Vector3(...data.atoms[to].pos);
    const delta = b.clone().sub(a);
    if (!delta.lengthSq()) continue;
    items.push({
      type: 'cylinder',
      pos: a.add(b).multiplyScalar(0.5).toArray(),
      scale: [0.3, delta.length(), 0.3],
      axis: delta.normalize(),
      color: '#ccc',
    });
  }
  return items;
}

function mount(canvas, report) {
  const context = canvas.getContext('webgl2', { antialias: true, alpha: true });
  if (!context) {
    report('WebGL 2 is unavailable. Enable hardware acceleration and try again.');
    return;
  }
  const renderer = new WebGLRenderer({ canvas, context, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  const group = new Group();
  const key = new DirectionalLight(0xffffff, 3);
  key.position.set(3, 4, 5);
  const rim = new DirectionalLight(0xbfdcff, 2);
  rim.position.set(-3, 0, -4);
  scene.add(group, key, rim, new HemisphereLight(0xffffff, 0x596672, 1.45));
  const camera = new PerspectiveCamera(45, 1, 0.01, 1000);
  camera.position.set(2, 1.9, 5);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  const timer = new Timer();
  timer.connect(document);
  const geometries = new Map();
  function geometry(type) {
    if (!geometries.has(type)) {
      let shape;
      switch (type) {
        case 'sphere':
          shape = new SphereGeometry(0.5, 32, 24);
          break;
        case 'cone':
          shape = new ConeGeometry(0.5, 1, 32);
          break;
        case 'cylinder':
          shape = new CylinderGeometry(0.5, 0.5, 1, 24);
          break;
        case 'torus':
          shape = new TorusGeometry(0.5, 0.16, 16, 64);
          break;
        default:
          shape = new BoxGeometry();
      }
      geometries.set(type, shape);
    }
    return geometries.get(type);
  }

  let visible = true,
    lost = false,
    frame = 0,
    select,
    fit,
    first = true;
  function queue() {
    if (!frame && visible && !lost && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function draw(now) {
    frame = 0;
    if (!visible || lost || document.hidden) return;
    timer.update(now);
    controls.update(Math.min(timer.getDelta(), 0.05));
    renderer.render(scene, camera);
    if (controls.autoRotate) queue();
  }
  function fitCamera() {
    const box = new Box3().setFromObject(group);
    if (box.isEmpty()) return;
    const radius = Math.max(0.1, box.getSize(new Vector3()).length() / 2);
    const halfFov = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.min(1, camera.aspect));
    const distance = (radius * 1.08) / Math.sin(halfFov);
    controls.target.copy(box.getCenter(new Vector3()));
    camera.position.set(2, 1.9, 5).setLength(distance).add(controls.target);
    camera.near = distance / 1000;
    camera.far = distance * 100;
    camera.updateProjectionMatrix();
    controls.update();
    controls.saveState();
  }
  function resize() {
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (fit) fitCamera();
    queue();
  }
  const size = new ResizeObserver(resize);
  size.observe(canvas);
  const visibility = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    queue();
  });
  visibility.observe(canvas);
  function pick(e) {
    if (!select) return;
    const rect = canvas.getBoundingClientRect();
    const pointer = new Vector2(
      ((e.clientX - rect.left) * 2) / rect.width - 1,
      1 - ((e.clientY - rect.top) * 2) / rect.height,
    );
    const ray = new Raycaster();
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects(group.children, false)[0];
    if (hit) select(group.children.indexOf(hit.object));
  }
  function onLoss(event) {
    event.preventDefault();
    lost = true;
    report('The 3D graphics connection was interrupted.');
  }
  function onRestore() {
    lost = false;
    report('');
    resize();
  }
  canvas.addEventListener('webglcontextlost', onLoss);
  canvas.addEventListener('webglcontextrestored', onRestore);
  canvas.addEventListener('click', pick);
  controls.addEventListener('change', queue);
  document.addEventListener('visibilitychange', queue);
  resize();

  return {
    controls,
    update({ data, active, onPick, interactive, autoRotate, frameModel }) {
      fit = frameModel;
      select = onPick;
      controls.enabled = interactive;
      controls.autoRotate = !!autoRotate;
      controls.autoRotateSpeed = frameModel ? 0.5 : 2;
      key.intensity = data.light ?? 3;
      const shapes = primitives(data);
      while (group.children.length > shapes.length) {
        const mesh = group.children.at(-1);
        mesh.material.dispose();
        group.remove(mesh);
      }
      shapes.forEach((item, i) => {
        const shape = geometry(item.type);
        let mesh = group.children[i];
        if (!mesh) {
          mesh = new Mesh(shape, new MeshStandardMaterial({ roughness: 0.34 }));
          group.add(mesh);
        }
        mesh.geometry = shape;
        mesh.position.fromArray(item.pos || [0, 0, 0]);
        mesh.scale.fromArray(item.scale || [1, 1, 1]);
        if (item.type === 'torus' && !frameModel) mesh.scale.multiplyScalar(1.36);
        mesh.rotation.set(...(item.rotation || [0, 0, 0]));
        if (item.axis) mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), item.axis);
        mesh.material.color.set(item.color || '#3b82f6');
        mesh.material.metalness = item.metal ?? 0.12;
        mesh.material.emissive.copy(mesh.material.color);
        mesh.material.emissiveIntensity = active === i ? 0.1 : 0;
      });
      if (fit || first) fitCamera();
      first = false;
      queue();
    },
    dispose() {
      cancelAnimationFrame(frame);
      visibility.disconnect();
      size.disconnect();
      document.removeEventListener('visibilitychange', queue);
      canvas.removeEventListener('webglcontextlost', onLoss);
      canvas.removeEventListener('webglcontextrestored', onRestore);
      canvas.removeEventListener('click', pick);
      controls.removeEventListener('change', queue);
      timer.dispose();
      controls.dispose();
      group.children.forEach((mesh) => mesh.material.dispose());
      geometries.forEach((shape) => shape.dispose());
      renderer.dispose();
    },
  };
}

// Canvas lifetime follows the mounted viewer. Editing, selection and resizing only update its scene.
export function SceneCanvas({
  data,
  active,
  onPick,
  interactive = true,
  autoRotate,
  frameModel = false,
  orbitRef,
}) {
  const canvas = useRef(null);
  const session = useRef(null);
  const [attempt, retry] = useState(0);
  const [error, report] = useState('');
  useEffect(() => {
    const current = mount(canvas.current, report);
    session.current = current;
    if (orbitRef) orbitRef.current = current?.controls;
    return () => {
      current?.dispose();
      session.current = null;
      if (orbitRef) orbitRef.current = null;
    };
  }, [orbitRef, attempt]);
  useEffect(() => {
    session.current?.update({ data, active, onPick, interactive, autoRotate, frameModel });
  }, [data, active, onPick, interactive, autoRotate, frameModel, attempt, orbitRef]);
  return (
    <div className="relative w-full h-full">
      <canvas
        key={attempt}
        ref={canvas}
        aria-label="3D scene"
        className="block w-full h-full"
        style={{ pointerEvents: interactive ? 'auto' : 'none' }}
      />
      {error && (
        <div
          role="alert"
          className="absolute inset-0 bg-zinc-950 text-center text-sm text-zinc-200 grid place-content-center px-4 whitespace-normal"
        >
          {error}
          <button
            type="button"
            className="mt-3 text-emerald-300"
            onClick={(e) => {
              e.stopPropagation();
              report('');
              retry((n) => n + 1);
            }}
          >
            Retry preview
          </button>
        </div>
      )}
    </div>
  );
}
