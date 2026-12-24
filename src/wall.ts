import { Mesh, Program, Renderer, Texture, Triangle } from 'ogl';
import type { HeatGrid } from './heat';
import type { Layout } from './layout';

/** Heat is stored in 8 bits, so 255 stands for this temperature. */
const HEAT_RANGE = 1.25;

const vertex = /* glsl */ `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`;

const fragment = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uGrid;   // the rows on screen. r: heat, g: material
uniform float uFirstRow;   // page row at the top of the canvas
uniform float uHeight;     // canvas height, device pixels
uniform float uCell;       // cell size, device pixels
uniform float uLine;       // border width, device pixels
uniform float uTime;
uniform float uDither;
out vec4 color;

const vec3 WALL[8] = vec3[8](
  vec3(0.000, 0.000, 0.000),
  vec3(0.130, 0.030, 0.240),
  vec3(0.295, 0.060, 0.525),
  vec3(0.560, 0.100, 0.610),
  vec3(0.850, 0.200, 0.380),
  vec3(1.000, 0.415, 0.100),
  vec3(1.000, 0.650, 0.100),
  vec3(1.000, 0.895, 0.360));

// Words and drawings stay bright at every temperature.
const vec3 WORD[6] = vec3[6](
  vec3(0.800, 0.795, 0.840),
  vec3(0.770, 0.600, 1.000),
  vec3(1.000, 0.450, 0.720),
  vec3(1.000, 0.520, 0.200),
  vec3(1.000, 0.790, 0.250),
  vec3(1.000, 0.970, 0.800));

// Cold color per material, see materials.ts: wall, word, quiet, paper, iron, stone.
const vec3 COLD[6] = vec3[6](
  vec3(0.0), vec3(0.800, 0.795, 0.840), vec3(0.0),
  vec3(0.900, 0.890, 0.900), vec3(0.330, 0.345, 0.400), vec3(0.560, 0.540, 0.570));

const float BAYER[16] = float[16](
  0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);

float hash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 e = vec2(0.0, 1.0);
  return mix(
    mix(mix(hash(i), hash(i + e.yxx), f.x), mix(hash(i + e.xyx), hash(i + e.yyx), f.x), f.y),
    mix(mix(hash(i + e.xxy), hash(i + e.yxy), f.x), mix(hash(i + e.xyy), hash(i + e.yyy), f.x), f.y),
    f.z);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uHeight - gl_FragCoord.y);
  ivec2 cell = ivec2(floor(p / uCell));
  vec2 local = p - vec2(cell) * uCell;

  vec4 data = texelFetch(uGrid, cell, 0);
  float heat = data.r * ${HEAT_RANGE.toFixed(2)};
  int material = int(data.g * 255.0 + 0.5);
  if (material == 2) { color = vec4(0.0, 0.0, 0.0, 1.0); return; }
  bool word = material != 0;

  // From here on, count rows from the top of the page so patterns stick to it.
  cell.y += int(uFirstRow);
  vec2 id = vec2(cell);

  // Idle life: a slow swell across the wall plus a quicker flutter per pixel.
  float swell = noise(vec3(id * 0.13, uTime * 0.28));
  float flutter = noise(vec3(id * 0.9 + 40.0, uTime * 0.8));
  float idle = smoothstep(0.3, 0.8, swell * 0.65 + flutter * 0.35);

  // Dither: each pixel rounds to a color step at its own Bayer threshold.
  float bayer = (BAYER[(cell.y & 3) * 4 + (cell.x & 3)] + 0.5) / 16.0 - 0.5;
  float shimmer = (flutter - 0.5) * 0.9 * smoothstep(0.03, 0.2, heat);
  float offset = bayer * uDither + shimmer;

  vec3 fill;
  if (word) {
    int step = int(clamp(floor(heat * 5.0 + offset + 0.5), 0.0, 5.0));
    if (material != 1 && heat < 0.02) step = 0;
    fill = step == 0 ? COLD[material] * (0.86 + 0.14 * idle) : WORD[step];
  } else {
    int step = int(clamp(floor(heat * 7.0 + offset + 0.5), 0.0, 7.0));
    if (heat < 0.02) step = 0;
    fill = step == 0 ? vec3(0.012, 0.012, 0.015) + vec3(0.070, 0.068, 0.078) * idle : WALL[step];
  }

  // Pixels shrink as they breathe, and more when pressed by heat.
  float inset = uCell * ((word ? 0.02 : 0.07) * (1.0 - idle) + 0.10 * smoothstep(0.1, 1.0, heat));
  vec2 edge = min(local - uLine, uCell - local);
  float inside = clamp(min(edge.x, edge.y) - inset + 0.5, 0.0, 1.0);
  bool line = min(local.x, local.y) < uLine;

  vec3 border = vec3(0.150, 0.150, 0.160) + 0.05 * idle;
  color = vec4(line ? border : fill * inside, 1.0);
}`;

export class Wall {
  private renderer: Renderer;
  private program: Program;
  private mesh: Mesh;
  private texture: Texture;
  private data = new Uint8Array(4);
  private layout!: Layout;
  private viewRows = 1;
  private firstRow = -1;

  /** Throws if WebGL2 is not available. */
  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new Renderer({ canvas, dpr: 1, alpha: false, depth: false, webgl: 2 });
    const { gl } = this.renderer;
    if (!this.renderer.isWebgl2) throw new Error('WebGL2 is not available');
    this.texture = new Texture(gl, {
      image: this.data,
      width: 1,
      height: 1,
      generateMipmaps: false,
      flipY: false,
      minFilter: gl.NEAREST,
      magFilter: gl.NEAREST,
    });
    this.program = new Program(gl, {
      vertex,
      fragment,
      depthTest: false,
      uniforms: {
        uGrid: { value: this.texture },
        uFirstRow: { value: 0 },
        uHeight: { value: 1 },
        uCell: { value: 1 },
        uLine: { value: 1 },
        uTime: { value: 0 },
        uDither: { value: 1 },
      },
    });
    this.mesh = new Mesh(gl, { geometry: new Triangle(gl), program: this.program });
  }

  /**
   * The canvas sits in the page and scrolls with it, so text and pixels never drift apart.
   * It is taller than the window, which hides the moment between scrolling and redrawing.
   */
  resize(layout: Layout, dpr: number) {
    const { cols, rows, cell, deviceCell } = layout;
    this.layout = layout;
    this.viewRows = Math.min(rows, Math.ceil((innerHeight * 1.8) / cell));
    this.firstRow = -1;

    const width = Math.round(document.documentElement.clientWidth * dpr);
    const height = this.viewRows * deviceCell;
    this.renderer.setSize(width, height);
    this.canvas.style.width = `${width / dpr}px`;
    this.canvas.style.height = `${height / dpr}px`;

    const { uniforms } = this.program;
    uniforms.uHeight.value = height;
    uniforms.uCell.value = deviceCell;
    uniforms.uLine.value = Math.max(1, Math.round(dpr));

    this.data = new Uint8Array(cols * this.viewRows * 4);
    this.texture.image = this.data;
    this.texture.width = cols;
    this.texture.height = this.viewRows;
  }

  private follow() {
    const { rows, cell, cols, material } = this.layout;
    const above = Math.floor((this.viewRows - innerHeight / cell) / 2);
    const first = Math.max(0, Math.min(rows - this.viewRows, Math.floor(scrollY / cell) - above));
    if (first === this.firstRow) return;
    this.firstRow = first;
    this.canvas.style.top = `${first * cell}px`;
    this.program.uniforms.uFirstRow.value = first;
    const start = first * cols;
    for (let i = 0; i < cols * this.viewRows; i++) this.data[i * 4 + 1] = material[start + i];
  }

  draw({ heat, flash, cols }: HeatGrid, time: number, dither: number) {
    this.follow();
    const start = this.firstRow * cols;
    for (let i = 0; i < cols * this.viewRows; i++) {
      this.data[i * 4] = Math.min(255, (Math.max(heat[start + i], flash[start + i]) / HEAT_RANGE) * 255);
    }
    this.texture.needsUpdate = true;
    this.program.uniforms.uTime.value = time;
    this.program.uniforms.uDither.value = dither;
    this.renderer.render({ scene: this.mesh });
  }
}
