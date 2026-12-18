// Keep the iframe and camera controls in sync with ThreeView.
export const SPECIALIZED_3D_PROMPT = `Return exactly one fenced 3d block containing a complete HTML scene. No prose or extra blocks.
Use this skeleton, filling in the scene before animate(). Declare each variable once. Keep the HTML under 250 lines if possible and close the script, body, html and fence.
Build the requested subject with accurate proportions, recognizable silhouette and detailed grouped geometry. Frame it fully in a three-quarter view. Use procedural materials, key/fill/rim lighting, shadows and subtle motion where useful. Reuse geometry and materials. Use CanvasTexture sprites for labels. No external assets, loaders, fonts or network calls beyond the module imports.

<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>MakeChat 3D</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { overflow: hidden; background: #000; }
    canvas { display: block; }
  </style>
  <script type="importmap">
  {
    "imports": {
      "three": "https://unpkg.com/three@0.160.0/build/three.module.js",
      "three/addons/": "https://unpkg.com/three@0.160.0/examples/jsm/"
    }
  }
  </script>
</head>
<body>
  <script type="module">
    import * as THREE from 'three';
    import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
    import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
    import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
    import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
    import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

    // ═══ CORE SETUP (DO NOT MODIFY) ═══
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 2000);
    camera.position.set(0, 2, 12);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setSize(innerWidth, innerHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth > 1200 ? 1.25 : 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.body.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.4;
    controls.maxPolarAngle = Math.PI * 0.85;

    window.addEventListener('message', (e) => {
      if (e.data?.type === 'toggleRotate') controls.autoRotate = !controls.autoRotate;
      if (e.data?.type === 'resetCam') controls.reset();
    });
    addEventListener('resize', () => {
      if (innerWidth <= 0 || innerHeight <= 0) return;
      camera.aspect = innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(devicePixelRatio, innerWidth > 1200 ? 1.25 : 1.5));
      renderer.setSize(innerWidth, innerHeight);
      composer.setSize(innerWidth, innerHeight);
    });

    // ═══ POST-PROCESSING (PRE-BUILT — just adjust values) ═══
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(innerWidth, innerHeight),
      0.8,  // strength — adjust in your code
      0.4,  // radius
      0.85  // threshold
    );
    composer.addPass(bloomPass);

    // Build the requested subject and lights here. Adjust camera, target and bloom.
    controls.saveState();
    function animate() {
      requestAnimationFrame(animate);
      // Update scene animation here.
      controls.update();
      composer.render();
    }
    animate();
  </script>
</body>
</html>`;
