import type { ShelfBook, ShelfActivity } from "../lib/shelf";
import { ACTIVITY_ART, drawFigures, drawPlate } from "./pageArt";
import { COLUMNS, PAGE_HEIGHT, PAGE_WIDTH, ROWS, pageSection, writePage } from "./bookGeometry";

type Three = typeof import("three");
export interface OpenBook {
  /** Turn to a book. `way` 1 turns forward, -1 back, 0 swaps the pages at once. */
  open: (book: ShelfBook | null, activity: ShelfActivity, way: -1 | 0 | 1) => void;
  /** Paint a book's two pages before they are asked for, one at a time between frames. */
  prepare: (book: ShelfBook) => void;
  dispose: () => void;
}
const TURN_MS = 1050;

/**
 * An open book under a lamp. It draws a frame only while something moves (a page
 * turning, the view settling after the pointer), then stops, so a resting
 * dashboard costs nothing.
 */
export function createOpenBook(T: Three, host: HTMLElement, reduced: () => boolean, onFrame: () => void): OpenBook {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = T.NeutralToneMapping;
  renderer.toneMappingExposure = 1.06;
  host.appendChild(renderer.domElement);

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(19, 1, 0.1, 60);
  const disposables: { dispose: () => void }[] = [];
  const keep = <V extends { dispose: () => void }>(item: V): V => { disposables.push(item); return item; };
  const rig = new T.Group();
  scene.add(rig);

  // Light: a warm lamp from the upper left, a cool window from the right.
  scene.add(new T.HemisphereLight(0xfff4e6, 0x5a4a48, 1.42));
  const lamp = new T.SpotLight(0xfff0dc, 104, 0, 0.56, 1, 2);
  lamp.position.set(-2.9, 5.4, -2.5);
  lamp.target.position.set(0.1, 0, 0.1);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.camera.near = 2; lamp.shadow.camera.far = 12;
  lamp.shadow.bias = -0.0006; lamp.shadow.normalBias = 0.012; lamp.shadow.radius = 5;
  scene.add(lamp, lamp.target);
  const windowLight = new T.DirectionalLight(0xbfd0f0, 0.55);
  windowLight.position.set(4, 3, 1.5);
  scene.add(windowLight);

  const paint = (w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
    const element = document.createElement("canvas"); element.width = w; element.height = h;
    const ctx = element.getContext("2d"); if (ctx) draw(ctx);
    return keep(new T.CanvasTexture(element));
  };

  // The desk fades to nothing at its edges, so the lamplight sits in the page's own dark panel.
  const fade = paint(256, 256, (ctx) => {
    const g = ctx.createRadialGradient(128, 128, 10, 128, 128, 128);
    g.addColorStop(0, "#fff"); g.addColorStop(0.45, "#b5b5b5"); g.addColorStop(1, "#000");
    ctx.fillStyle = g; ctx.fillRect(0, 0, 256, 256);
  });
  const desk = new T.Mesh(keep(new T.PlaneGeometry(9.4, 7.4)), keep(new T.MeshStandardMaterial({ color: ACTIVITY_ART["Speed Reading"].desk, roughness: 0.8, metalness: 0.05, transparent: true, alphaMap: fade, depthWrite: false })));
  desk.rotation.x = -Math.PI / 2; desk.receiveShadow = true;
  rig.add(desk);

  const book = new T.Group();
  book.rotation.y = 0.1;
  rig.add(book);

  // Cloth boards.
  const weave = paint(128, 128, (ctx) => {
    ctx.fillStyle = "#808080"; ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 128; i += 2) { ctx.fillStyle = i % 4 ? "rgba(255,255,255,.2)" : "rgba(0,0,0,.2)"; ctx.fillRect(i, 0, 1, 128); ctx.fillRect(0, i, 128, 1); }
  });
  weave.wrapS = weave.wrapT = T.RepeatWrapping; weave.repeat.set(5, 5);
  const cloth = keep(new T.MeshStandardMaterial({ color: ACTIVITY_ART["Speed Reading"].cloth, roughness: 0.86, bumpMap: weave, bumpScale: 0.6 }));
  const boardShape = (() => {
    const w = PAGE_WIDTH * 2 + 0.05, h = PAGE_HEIGHT + 0.13, r = 0.05, shape = new T.Shape();
    shape.moveTo(-w / 2 + r, -h / 2); shape.lineTo(w / 2 - r, -h / 2); shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    shape.lineTo(w / 2, h / 2 - r); shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); shape.lineTo(-w / 2 + r, h / 2);
    shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); shape.lineTo(-w / 2, -h / 2 + r); shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return shape;
  })();
  const boards = new T.Mesh(keep(new T.ExtrudeGeometry(boardShape, { depth: 0.024, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 2, curveSegments: 6 })), cloth);
  boards.rotation.x = -Math.PI / 2; boards.position.y = 0.008; boards.castShadow = boards.receiveShadow = true;
  book.add(boards);

  // The stacked pages under each side, following the same curve as the page on top.
  const edges = paint(8, 128, (ctx) => {
    ctx.fillStyle = "#edc474"; ctx.fillRect(0, 0, 8, 128);
    for (let y = 0; y < 128; y += 3) { ctx.fillStyle = `rgba(110,66,16,${0.16 + (y * 7 % 5) * 0.05})`; ctx.fillRect(0, y, 8, 1); }
  });
  edges.colorSpace = T.SRGBColorSpace;
  const edgeMaterial = keep(new T.MeshStandardMaterial({ map: edges, roughness: 0.95, side: T.DoubleSide, emissive: 0xffffff, emissiveMap: edges, emissiveIntensity: 0.62 }));
  for (const side of [0, 1]) {
    const section = pageSection(side), points: number[] = [], uvs: number[] = [], faces: number[] = [];
    const strip = (from: number, to: number, z0: number, z1: number) => {
      const start = points.length / 3;
      for (let i = from; i <= to; i++) {
        const p = section[Math.min(i, COLUMNS)], z = z0 + (z1 - z0) * ((i - from) / Math.max(1, to - from));
        points.push(p.x, 0.032, z, p.x, p.y - 0.006, z); uvs.push(0, 0, 0, 1);
        if (i > from) { const a = start + (i - from - 1) * 2; faces.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
    };
    strip(0, COLUMNS, -PAGE_HEIGHT / 2, -PAGE_HEIGHT / 2);
    strip(0, COLUMNS, PAGE_HEIGHT / 2, PAGE_HEIGHT / 2);
    const tip = section[COLUMNS], start = points.length / 3;
    points.push(tip.x, 0.032, -PAGE_HEIGHT / 2, tip.x, tip.y - 0.006, -PAGE_HEIGHT / 2, tip.x, 0.032, PAGE_HEIGHT / 2, tip.x, tip.y - 0.006, PAGE_HEIGHT / 2);
    uvs.push(0, 0, 0, 1, 1, 0, 1, 1); faces.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
    const geometry = keep(new T.BufferGeometry());
    geometry.setAttribute("position", new T.Float32BufferAttribute(points, 3)); geometry.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(faces); geometry.computeVertexNormals();
    const mesh = new T.Mesh(geometry, edgeMaterial); mesh.castShadow = mesh.receiveShadow = true;
    book.add(mesh);
  }

  // Page surfaces share one grid. `recto` is read on the right, `verso` on the left.
  const grid = (turn: number, raise: number) => {
    const count = (COLUMNS + 1) * (ROWS + 1), positions = new Float32Array(count * 3), recto = new Float32Array(count * 2), verso = new Float32Array(count * 2), index: number[] = [];
    for (let row = 0, i = 0; row <= ROWS; row++) for (let column = 0; column <= COLUMNS; column++, i++) {
      recto.set([column / COLUMNS, row / ROWS], i * 2); verso.set([1 - column / COLUMNS, row / ROWS], i * 2);
      if (row < ROWS && column < COLUMNS) index.push(i, i + COLUMNS + 1, i + 1, i + 1, i + COLUMNS + 1, i + COLUMNS + 2);
    }
    writePage(positions, turn, raise);
    const make = (uv: Float32Array) => {
      const geometry = keep(new T.BufferGeometry());
      geometry.setAttribute("position", new T.BufferAttribute(positions, 3)); geometry.setAttribute("uv", new T.BufferAttribute(uv, 2));
      geometry.setIndex(index); geometry.computeVertexNormals();
      return geometry;
    };
    return { positions, recto: make(recto), verso: make(verso) };
  };
  const pageMaterial = (side: number) => keep(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, side: side as 0 | 1 }));
  const rightGrid = grid(0, 0), leftGrid = grid(1, 0), leafGrid = grid(0, 0.004);
  const right = new T.Mesh(rightGrid.recto, pageMaterial(T.FrontSide));
  const left = new T.Mesh(leftGrid.verso, pageMaterial(T.BackSide));
  const leafFront = new T.Mesh(leafGrid.recto, pageMaterial(T.FrontSide));
  const leafBack = new T.Mesh(leafGrid.verso, pageMaterial(T.BackSide));
  for (const mesh of [right, left, leafFront, leafBack]) { mesh.receiveShadow = true; mesh.frustumCulled = false; book.add(mesh); }
  leafFront.castShadow = true; leafFront.material.shadowSide = T.DoubleSide;
  leafFront.visible = leafBack.visible = false;

  // A ribbon lying in the fold and over the bottom edge.
  const ribbonPath = new T.CatmullRomCurve3([[0.015, 0.1, 0.1], [0.02, 0.1, 0.8], [0.03, 0.115, 1.08], [0.06, 0.03, 1.2], [0.12, 0.014, 1.38], [0.2, 0.014, 1.56]].map(([x, y, z]) => new T.Vector3(x, y, z)));
  const ribbonPoints = ribbonPath.getPoints(48), ribbonAt: number[] = [], ribbonIndex: number[] = [];
  ribbonPoints.forEach((p, i) => { const notch = i === 48 ? -0.05 : 0; ribbonAt.push(p.x - 0.034, p.y, p.z, p.x, p.y + 0.003, p.z + notch, p.x + 0.034, p.y, p.z); if (i) { const a = (i - 1) * 3; for (const s of [0, 1]) ribbonIndex.push(a + s, a + s + 3, a + s + 1, a + s + 1, a + s + 3, a + s + 4); } });
  const ribbonGeometry = keep(new T.BufferGeometry());
  ribbonGeometry.setAttribute("position", new T.Float32BufferAttribute(ribbonAt, 3)); ribbonGeometry.setIndex(ribbonIndex); ribbonGeometry.computeVertexNormals();
  const ribbon = new T.Mesh(ribbonGeometry, keep(new T.MeshStandardMaterial({ color: 0xb0552f, roughness: 0.5, side: T.DoubleSide })));
  ribbon.castShadow = ribbon.receiveShadow = true;
  book.add(ribbon);

  let current: { plate: InstanceType<Three["DataTexture"]>; figures: InstanceType<Three["DataTexture"]> } | null = null;
  const textures = new Map<string, InstanceType<Three["DataTexture"]>>();
  const print = (key: string, draw: () => HTMLCanvasElement) => {
    const known = textures.get(key);
    if (known) return known;
    // Raw pixels, top row first, which is how the pages are mapped. Giving WebGL the canvas itself
    // makes it flip and convert every row, a pause of a tenth of a second on each new book.
    const page = draw(), pixels = page.getContext("2d")!.getImageData(0, 0, page.width, page.height).data;
    const texture = new T.DataTexture(new Uint8Array(pixels.buffer), page.width, page.height);
    texture.generateMipmaps = true; texture.minFilter = T.LinearMipmapLinearFilter; texture.magFilter = T.LinearFilter;
    texture.needsUpdate = true;
    texture.colorSpace = T.SRGBColorSpace; texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    textures.set(key, texture);
    // Browsing a full shelf must not hold every page in graphics memory.
    for (const [name, item] of textures) {
      if (textures.size <= 12) break;
      if (item === texture || item === current?.plate || item === current?.figures || [left, right, leafFront, leafBack].some((mesh) => mesh.material.map === item)) continue;
      item.dispose(); textures.delete(name);
    }
    return texture;
  };
  const setMap = (mesh: typeof right, map: InstanceType<Three["DataTexture"]>) => {
    // Only the first page changes the shader. Marking every later swap would rebuild it in the middle of a turn.
    if (!mesh.material.map) mesh.material.needsUpdate = true;
    mesh.material.map = map;
  };

  let frame = 0, last = 0, visible = true, disposed = false;
  const view = { x: 0, y: 0, toX: 0, toY: 0 };
  let turn: { from: number; to: number; start: number; finish: () => void } | null = null;
  // The cloth and the desk move to the open book's colour together.
  const tint = { now: new T.Color(cloth.color), to: new T.Color(cloth.color) };
  const ground = { now: new T.Color(desk.material.color), to: new T.Color(desk.material.color) };

  const place = () => {
    const elevation = 0.93 + view.y * 0.05, distance = 7.1;
    camera.position.set(Math.sin(view.x * 0.09) * distance * 0.8, Math.sin(elevation) * distance, Math.cos(elevation) * distance);
    camera.lookAt(0, 0.05, 0.02);
  };
  const pose = (t: number) => {
    writePage(leafGrid.positions, t, 0.004);
    for (const geometry of [leafGrid.recto, leafGrid.verso]) { geometry.attributes.position.needsUpdate = true; geometry.computeVertexNormals(); }
  };
  const draw = (now: number) => {
    frame = 0;
    if (disposed || !visible || document.hidden) { last = 0; return; }
    const step = last ? Math.min(now - last, 50) : 16;
    last = now;
    let moving = false;
    if (turn) {
      turn.start ||= now;
      const t = Math.min(1, (now - turn.start) / TURN_MS), eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      pose(turn.from + (turn.to - turn.from) * eased);
      renderer.shadowMap.needsUpdate = true;
      if (t >= 1) { const { finish } = turn; turn = null; finish(); } else moving = true;
    }
    const ease = 1 - Math.exp(-step / 170);
    view.x += (view.toX - view.x) * ease; view.y += (view.toY - view.y) * ease;
    if (Math.abs(view.toX - view.x) + Math.abs(view.toY - view.y) > 0.002) moving = true;
    tint.now.lerp(tint.to, 1 - Math.exp(-step / 260)); cloth.color.copy(tint.now);
    ground.now.lerp(ground.to, 1 - Math.exp(-step / 260)); desk.material.color.copy(ground.now);
    if (Math.abs(tint.now.r - tint.to.r) + Math.abs(tint.now.g - tint.to.g) + Math.abs(tint.now.b - tint.to.b) > 0.004) moving = true;
    place();
    renderer.render(scene, camera);
    onFrame();
    if (moving) frame = requestAnimationFrame(draw); else last = 0;
  };
  const wake = () => { if (!frame && !disposed) frame = requestAnimationFrame(draw); };

  const printFigures = (book: ShelfBook | null) => print(book ? `figures:${book.id}:${book.lead.value}:${book.facts.map((f) => f.value).join()}` : "blank", () => drawFigures(book));
  const printPlate = (book: ShelfBook | null, activity: ShelfActivity) => print(`plate:${book?.id ?? activity}`, () => drawPlate(activity, book?.id ?? activity, !!book));

  const open: OpenBook["open"] = (next, activity, way) => {
    const figures = printFigures(next), plate = printPlate(next, activity);
    tint.to.set(ACTIVITY_ART[activity].cloth); ground.to.set(ACTIVITY_ART[activity].desk);
    if (turn) { const { finish } = turn; turn = null; finish(); }
    const old = current;
    current = { plate, figures };
    const settle = () => { setMap(left, plate); setMap(right, figures); leafFront.visible = leafBack.visible = false; renderer.shadowMap.needsUpdate = true; };
    if (!old || way === 0 || reduced()) { settle(); tint.now.copy(tint.to); ground.now.copy(ground.to); wake(); return; }
    setMap(leafFront, way === 1 ? old.figures : figures); setMap(leafBack, way === 1 ? plate : old.plate);
    if (way === 1) setMap(right, figures); else setMap(left, plate);
    pose(way === 1 ? 0 : 1);
    leafFront.visible = leafBack.visible = true;
    turn = { from: way === 1 ? 0 : 1, to: way === 1 ? 1 : 0, start: 0, finish: settle };
    for (const page of [plate, figures]) renderer.initTexture(page);
    wake();
  };

  const resize = () => {
    const { width, height } = host.getBoundingClientRect();
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // The book keeps its size beside the words on a wide panel and centres on a narrow one.
    const wide = width > 760;
    const shown = wide ? Math.min(1.03, (width * 0.57) / (height * 1.62)) : Math.min(1.1, width / (height * 1.66));
    rig.scale.setScalar(shown);
    camera.setViewOffset(width, height, wide ? -width * 0.22 : 0, wide ? height * 0.005 : 0, width, height);
    renderer.shadowMap.needsUpdate = true;
    wake();
  };
  const onPointer = (event: PointerEvent) => {
    if (event.pointerType === "touch" || reduced()) return;
    const box = host.getBoundingClientRect();
    view.toX = Math.max(-1, Math.min(1, ((event.clientX - box.left) / box.width - 0.5) * 2)); view.toY = Math.max(-1, Math.min(1, ((event.clientY - box.top) / box.height - 0.5) * 2));
    wake();
  };
  const onLeave = () => { view.toX = view.toY = 0; wake(); };
  const surface = host.parentElement ?? host;
  surface.addEventListener("pointermove", onPointer); surface.addEventListener("pointerleave", onLeave);
  document.addEventListener("visibilitychange", wake);
  const sizes = new ResizeObserver(resize); sizes.observe(host);
  const seen = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) wake(); }); seen.observe(host);
  resize();

  return {
    open,
    prepare(book) {
      for (const paintPage of [() => printPlate(book, book.activity), () => printFigures(book)]) setTimeout(() => { if (!disposed && !turn) renderer.initTexture(paintPage()); }, 0);
    },
    dispose() {
      disposed = true; cancelAnimationFrame(frame); sizes.disconnect(); seen.disconnect();
      surface.removeEventListener("pointermove", onPointer); surface.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", wake);
      textures.forEach((texture) => texture.dispose()); disposables.forEach((item) => item.dispose());
      renderer.dispose(); renderer.domElement.remove();
    },
  };
}
