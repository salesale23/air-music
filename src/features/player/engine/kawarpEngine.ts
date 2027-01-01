import { loadCoverElement } from "@/features/covers";
import * as windowVisibility from "@/shared/utils/windowVisibility";

const BLUR_RESOLUTION = 160;
const WARP_DOWNSCALE = 0.25;
const FPS_CAP = 30;
const FRAME_INTERVAL_MS = 1000 / FPS_CAP;
const FRAME_TOLERANCE_MS = 2;
const VERTEX_COUNT = 6;
const QUAD_POSITIONS = new Float32Array([
  -1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1,
]);
const QUAD_TEX_COORDS = new Float32Array([0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1]);

const VERTEX_SRC = `
  attribute vec2 a_position;
  attribute vec2 a_texCoord;
  varying vec2 v_texCoord;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
    v_texCoord = a_texCoord;
  }
`;

const KAWASE_SRC = `
  precision highp float;
  uniform sampler2D u_texture;
  uniform vec2 u_resolution;
  uniform float u_offset;
  varying vec2 v_texCoord;

  void main() {
    highp vec2 texelSize = 1.0 / u_resolution;
    highp vec4 color = vec4(0.0);

    color += texture2D(u_texture, v_texCoord + vec2(-u_offset, -u_offset) * texelSize);
    color += texture2D(u_texture, v_texCoord + vec2(u_offset, -u_offset) * texelSize);
    color += texture2D(u_texture, v_texCoord + vec2(-u_offset, u_offset) * texelSize);
    color += texture2D(u_texture, v_texCoord + vec2(u_offset, u_offset) * texelSize);

    gl_FragColor = color * 0.25;
  }
`;

const ALBUM_BLEND_SRC = `
  precision highp float;
  uniform sampler2D u_texture1;
  uniform sampler2D u_texture2;
  uniform float u_blend;
  varying vec2 v_texCoord;

  void main() {
    vec4 color1 = texture2D(u_texture1, v_texCoord);
    vec4 color2 = texture2D(u_texture2, v_texCoord);
    gl_FragColor = mix(color1, color2, u_blend);
  }
`;

const TINT_SRC = `
  precision highp float;
  uniform sampler2D u_texture;
  uniform vec3 u_tintColor;
  uniform float u_tintIntensity;
  varying vec2 v_texCoord;

  void main() {
    vec4 color = texture2D(u_texture, v_texCoord);
    float luma = dot(color.rgb, vec3(0.299, 0.587, 0.114));
    float darkMask = 1.0 - smoothstep(0.0, 0.5, luma);
    color.rgb = mix(color.rgb, u_tintColor, darkMask * u_tintIntensity);
    gl_FragColor = color;
  }
`;

const WARP_SRC = `
  precision highp float;
  uniform sampler2D u_texture;
  uniform float u_time;
  uniform float u_intensity;
  varying vec2 v_texCoord;

  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec3 permute(vec3 x) { return mod289(((x*34.0)+1.0)*x); }

  float snoise(vec2 v) {
    const vec4 C = vec4(0.211324865405187, 0.366025403784439,
                        -0.577350269189626, 0.024390243902439);
    vec2 i  = floor(v + dot(v, C.yy));
    vec2 x0 = v - i + dot(i, C.xx);
    vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    vec4 x12 = x0.xyxy + C.xxzz;
    x12.xy -= i1;
    i = mod289(i);
    vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
    vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0);
    m = m*m; m = m*m;
    vec3 x = 2.0 * fract(p * C.www) - 1.0;
    vec3 h = abs(x) - 0.5;
    vec3 ox = floor(x + 0.5);
    vec3 a0 = x - ox;
    m *= 1.79284291400159 - 0.85373472095314 * (a0*a0 + h*h);
    vec3 g;
    g.x = a0.x * x0.x + h.x * x0.y;
    g.yz = a0.yz * x12.xz + h.yz * x12.yw;
    return 130.0 * dot(m, g);
  }

  void main() {
    vec2 uv = v_texCoord;
    float t = u_time * 0.08;

    vec2 q = vec2(
      snoise(uv * 0.5 + vec2(t * 0.6, t * 0.4)),
      snoise(uv * 0.5 + vec2(-t * 0.5, t * 0.7) + vec2(43.12, 17.89))
    );

    vec2 r = vec2(
      snoise(uv * 1.1 + q * 0.7 + vec2(t * 0.9, -t * 0.7)),
      snoise(uv * 1.1 + q * 0.7 + vec2(-t * 0.6, t * 1.0) + vec2(92.41, 61.27))
    );

    vec2 warp = (q * 0.6 + r * 0.4);
    vec2 warpedUV = uv + warp * (u_intensity * 0.28);
    warpedUV = clamp(warpedUV, 0.0, 1.0);

    gl_FragColor = texture2D(u_texture, warpedUV);
  }
`;

const OUTPUT_SRC = `
  precision highp float;
  uniform sampler2D u_texture;
  uniform float u_saturation;
  uniform float u_dithering;
  uniform float u_time;
  uniform float u_scale;
  uniform vec2 u_resolution;
  varying vec2 v_texCoord;

  highp float hash(highp vec3 p) {
    p = fract(p * 0.1031);
    p += vec3(dot(p, p.zyx + 31.32));
    return fract((p.x + p.y) * p.z);
  }

  void main() {
    vec2 uv = (v_texCoord - 0.5) / u_scale + 0.5;
    uv = clamp(uv, 0.0, 1.0);

    vec4 color = texture2D(u_texture, uv);

    vec2 center = v_texCoord - 0.5;
    float vignette = 1.0 - dot(center, center) * 0.3;
    color.rgb *= vignette;

    float gray = dot(color.rgb, vec3(0.299, 0.587, 0.114));
    color.rgb = mix(vec3(gray), color.rgb, u_saturation);

    highp vec2 pixelPos = floor(v_texCoord * u_resolution);
    highp float noise = hash(vec3(pixelPos, floor(u_time * 60.0)));
    color.rgb += (noise - 0.5) * u_dithering;

    gl_FragColor = vec4(color.rgb, 1.0);
  }
`;

interface RenderTarget {
  fbo: WebGLFramebuffer;
  glTexture: WebGLTexture;
  width: number;
  height: number;
}

interface UniformBindings {
  blurSlots: {
    res: WebGLUniformLocation | null;
    glTexture: WebGLUniformLocation | null;
    offset: WebGLUniformLocation | null;
  };
  blendSlots: {
    first: WebGLUniformLocation | null;
    second: WebGLUniformLocation | null;
    mix: WebGLUniformLocation | null;
  };
  warpSlots: {
    glTexture: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    intensity: WebGLUniformLocation | null;
  };
  tintSlots: {
    glTexture: WebGLUniformLocation | null;
    color: WebGLUniformLocation | null;
    amount: WebGLUniformLocation | null;
  };
  outputSlots: {
    glTexture: WebGLUniformLocation | null;
    saturation: WebGLUniformLocation | null;
    dithering: WebGLUniformLocation | null;
    time: WebGLUniformLocation | null;
    scale: WebGLUniformLocation | null;
    res: WebGLUniformLocation | null;
  };
}

export interface KawarpOptions {
  scale?: number;
  dithering?: number;
  tintIntensity?: number;
  tintColor?: [number, number, number];
  saturation?: number;
  transitionDuration?: number;
  animationSpeed?: number;
  blurPasses?: number;
  warpIntensity?: number;
}

const DEFAULT_SETTINGS: Required<KawarpOptions> = {
  scale: 1.2,
  dithering: 0.012,
  tintIntensity: 0.15,
  tintColor: [0.157, 0.157, 0.235],
  saturation: 1.4,
  transitionDuration: 1000,
  animationSpeed: 1.0,
  blurPasses: 8,
  warpIntensity: 1.1,
};

function resolveSettings(options: KawarpOptions): Required<KawarpOptions> {
  const merged: Required<KawarpOptions> = { ...DEFAULT_SETTINGS };
  const keys = Object.keys(DEFAULT_SETTINGS) as Array<keyof KawarpOptions>;
  for (const key of keys) {
    const value = options[key];
    if (value !== undefined) (merged as Record<string, unknown>)[key] = value;
  }
  return merged;
}

function requireNonNull<T>(value: T | null, message: string): T {
  if (!value) throw new Error(message);
  return value;
}

type CoverSource = ImageBitmap | HTMLImageElement;

/** WebGL animated backdrop: cover art, tint, Kawase blur, album crossfade, domain warp, graded output at 30fps. */
export class KawarpEngine {
  private readonly canvasEl: HTMLCanvasElement;
  private readonly webgl: WebGLRenderingContext;
  private readonly blurProgram: WebGLProgram;
  private readonly mixProgram: WebGLProgram;
  private readonly tintProgram: WebGLProgram;
  private readonly warpProgram: WebGLProgram;
  private readonly outputProgram: WebGLProgram;
  private readonly positionBuffer: WebGLBuffer;
  private readonly texCoordBuffer: WebGLBuffer;
  private readonly coverSource: WebGLTexture;
  private readonly pingBuffer: RenderTarget;
  private readonly pongBuffer: RenderTarget;
  private frontCover: RenderTarget;
  private nextCover: RenderTarget;
  private readonly blendBuffer: RenderTarget;
  private warpBuffer: RenderTarget;
  private readonly config: Required<KawarpOptions>;
  private readonly locations: UniformBindings;

  private frameHandle: number | null = null;
  private previousTick = 0;
  private clockSeconds = 0;
  private running = false;
  private crossfading = false;
  private blendStartMs = 0;
  private loadToken = 0;
  private coverReady = false;

  private readonly tick = (timestamp: number) => {
    if (!this.running) return;
    if (!windowVisibility.isWindowVisible()) {
      this.frameHandle = null;
      return;
    }
    this.frameHandle = requestAnimationFrame(this.tick);
    if (timestamp - this.previousTick < FRAME_INTERVAL_MS - FRAME_TOLERANCE_MS)
      return;
    const deltaSeconds = (timestamp - this.previousTick) / 1000;
    this.previousTick = timestamp;
    this.clockSeconds += deltaSeconds * this.config.animationSpeed;
    this.paintFrame(this.clockSeconds, timestamp);
  };

  private readonly visibilityUnsubscribe =
    windowVisibility.onWindowVisibilityChange((visible) => {
      if (!visible || !this.running || this.frameHandle !== null) return;
      this.previousTick = performance.now();
      this.frameHandle = requestAnimationFrame(this.tick);
    });

  constructor(canvasEl: HTMLCanvasElement, options: KawarpOptions = {}) {
    // Half-resolution blur is light work; powerPreference stays at default so
    // hybrid laptops do not wake the discrete GPU for a backdrop.
    const gfx = canvasEl.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: true,
      powerPreference: "default",
    });
    if (!gfx) throw new Error("WebGL not supported");
    this.canvasEl = canvasEl;
    this.webgl = gfx;
    this.config = resolveSettings(options);

    this.blurProgram = this.buildProgram(VERTEX_SRC, KAWASE_SRC);
    this.mixProgram = this.buildProgram(VERTEX_SRC, ALBUM_BLEND_SRC);
    this.tintProgram = this.buildProgram(VERTEX_SRC, TINT_SRC);
    this.warpProgram = this.buildProgram(VERTEX_SRC, WARP_SRC);
    this.outputProgram = this.buildProgram(VERTEX_SRC, OUTPUT_SRC);
    this.locations = this.collectUniforms();

    this.positionBuffer = this.createStaticBuffer(QUAD_POSITIONS);
    this.texCoordBuffer = this.createStaticBuffer(QUAD_TEX_COORDS);
    this.coverSource = this.allocateTexture();
    this.pingBuffer = this.createTarget(BLUR_RESOLUTION, BLUR_RESOLUTION);
    this.pongBuffer = this.createTarget(BLUR_RESOLUTION, BLUR_RESOLUTION);
    this.frontCover = this.createTarget(BLUR_RESOLUTION, BLUR_RESOLUTION);
    this.nextCover = this.createTarget(BLUR_RESOLUTION, BLUR_RESOLUTION);
    this.blendBuffer = this.createTarget(BLUR_RESOLUTION, BLUR_RESOLUTION);
    const [warpW, warpH] = this.computeWarpSize();
    this.warpBuffer = this.createTarget(warpW, warpH);
  }

  private collectUniforms(): UniformBindings {
    const gfx = this.webgl;
    const at = (programHandle: WebGLProgram, name: string) =>
      gfx.getUniformLocation(programHandle, name);
    return {
      blurSlots: {
        res: at(this.blurProgram, "u_resolution"),
        glTexture: at(this.blurProgram, "u_texture"),
        offset: at(this.blurProgram, "u_offset"),
      },
      blendSlots: {
        first: at(this.mixProgram, "u_texture1"),
        second: at(this.mixProgram, "u_texture2"),
        mix: at(this.mixProgram, "u_blend"),
      },
      warpSlots: {
        glTexture: at(this.warpProgram, "u_texture"),
        time: at(this.warpProgram, "u_time"),
        intensity: at(this.warpProgram, "u_intensity"),
      },
      tintSlots: {
        glTexture: at(this.tintProgram, "u_texture"),
        color: at(this.tintProgram, "u_tintColor"),
        amount: at(this.tintProgram, "u_tintIntensity"),
      },
      outputSlots: {
        glTexture: at(this.outputProgram, "u_texture"),
        saturation: at(this.outputProgram, "u_saturation"),
        dithering: at(this.outputProgram, "u_dithering"),
        time: at(this.outputProgram, "u_time"),
        scale: at(this.outputProgram, "u_scale"),
        res: at(this.outputProgram, "u_resolution"),
      },
    };
  }

  private computeWarpSize(): [number, number] {
    const scaledW = Math.round(this.canvasEl.width * WARP_DOWNSCALE);
    const scaledH = Math.round(this.canvasEl.height * WARP_DOWNSCALE);
    return [Math.max(1, scaledW), Math.max(1, scaledH)];
  }

  private alignWarpBuffer(): void {
    const [width, height] = this.computeWarpSize();
    if (this.warpBuffer.width === width && this.warpBuffer.height === height)
      return;
    this.destroyTarget(this.warpBuffer);
    this.warpBuffer = this.createTarget(width, height);
  }

  public resize(): void {
    this.alignWarpBuffer();
    if (this.coverReady) this.paintFrame(this.clockSeconds, performance.now());
  }

  public renderImmediate(): void {
    if (this.coverReady) this.paintFrame(this.clockSeconds, performance.now());
  }

  public async loadImage(
    sourceUrl: string,
    preDecoded?: HTMLImageElement,
  ): Promise<void> {
    if (!sourceUrl) return;
    const generation = ++this.loadToken;
    let decodedCover: CoverSource | null = null;
    const hasPreDecoded =
      Boolean(preDecoded) &&
      Boolean(preDecoded?.complete) &&
      (preDecoded?.naturalWidth ?? 0) > 0;
    if (hasPreDecoded && preDecoded) decodedCover = preDecoded;
    if (!decodedCover) {
      decodedCover = (await loadCoverElement(sourceUrl)) ?? null;
      if (!decodedCover) throw new Error(`Failed to load image: ${sourceUrl}`);
    }
    if (generation !== this.loadToken) {
      this.closeBitmap(decodedCover);
      return;
    }

    const gfx = this.webgl;
    gfx.bindTexture(gfx.TEXTURE_2D, this.coverSource);
    gfx.pixelStorei(gfx.UNPACK_FLIP_Y_WEBGL, 0);
    try {
      gfx.texImage2D(
        gfx.TEXTURE_2D,
        0,
        gfx.RGBA,
        gfx.RGBA,
        gfx.UNSIGNED_BYTE,
        decodedCover,
      );
    } catch {
      await this.decodeIntoTexture(sourceUrl, generation);
    }
    this.closeBitmap(decodedCover);
    this.activateCover();
  }

  private closeBitmap(decodedCover: CoverSource | null): void {
    if (!decodedCover || !("close" in decodedCover)) return;
    const closable = decodedCover as ImageBitmap;
    if (typeof closable.close === "function") closable.close();
  }

  private async decodeIntoTexture(
    sourceUrl: string,
    generation: number,
  ): Promise<void> {
    const gfx = this.webgl;
    let clean: ImageBitmap | null = null;
    try {
      const response = await fetch(sourceUrl, { mode: "cors" });
      if (response.ok) clean = await createImageBitmap(await response.blob());
    } catch {
      /* fetching and decoding the fallback is best-effort */
    }
    if (!clean) return;
    if (generation === this.loadToken) {
      gfx.texImage2D(
        gfx.TEXTURE_2D,
        0,
        gfx.RGBA,
        gfx.RGBA,
        gfx.UNSIGNED_BYTE,
        clean,
      );
    }
    clean.close();
  }

  private activateCover(): void {
    if (!this.coverReady) {
      this.blurCover(this.nextCover);
      this.blurCover(this.frontCover);
      this.coverReady = true;
      this.crossfading = false;
      return;
    }
    const previousFront = this.frontCover;
    this.frontCover = this.nextCover;
    this.nextCover = previousFront;
    this.blurCover(this.nextCover);
    this.crossfading = true;
    this.blendStartMs = performance.now();
  }

  private bindTexture(unit: number, glTexture: WebGLTexture | null): void {
    const gfx = this.webgl;
    const slot = unit === 0 ? gfx.TEXTURE0 : gfx.TEXTURE1;
    gfx.activeTexture(slot);
    gfx.bindTexture(gfx.TEXTURE_2D, glTexture);
  }

  private blurCover(destination: RenderTarget): void {
    const gfx = this.webgl;
    this.bindTexture(1, null);
    this.bindTexture(0, null);

    gfx.useProgram(this.tintProgram);
    this.bindGeometry();
    gfx.bindFramebuffer(gfx.FRAMEBUFFER, this.pingBuffer.fbo);
    gfx.viewport(0, 0, BLUR_RESOLUTION, BLUR_RESOLUTION);
    this.bindTexture(0, this.coverSource);
    gfx.uniform1i(this.locations.tintSlots.glTexture, 0);
    gfx.uniform3fv(this.locations.tintSlots.color, this.config.tintColor);
    gfx.uniform1f(this.locations.tintSlots.amount, this.config.tintIntensity);
    gfx.drawArrays(gfx.TRIANGLES, 0, VERTEX_COUNT);

    gfx.useProgram(this.blurProgram);
    this.bindGeometry();
    gfx.uniform2f(
      this.locations.blurSlots.res,
      BLUR_RESOLUTION,
      BLUR_RESOLUTION,
    );
    gfx.uniform1i(this.locations.blurSlots.glTexture, 0);
    let source = this.pingBuffer;
    let destinationBuffer = this.pongBuffer;
    for (let pass = 0; pass < this.config.blurPasses; pass++) {
      gfx.bindFramebuffer(gfx.FRAMEBUFFER, destinationBuffer.fbo);
      gfx.viewport(0, 0, BLUR_RESOLUTION, BLUR_RESOLUTION);
      gfx.bindTexture(gfx.TEXTURE_2D, source.glTexture);
      gfx.uniform1f(this.locations.blurSlots.offset, pass + 0.5);
      gfx.drawArrays(gfx.TRIANGLES, 0, VERTEX_COUNT);
      const swap = source;
      source = destinationBuffer;
      destinationBuffer = swap;
    }

    gfx.bindTexture(gfx.TEXTURE_2D, null);
    gfx.bindFramebuffer(gfx.FRAMEBUFFER, destination.fbo);
    gfx.viewport(0, 0, BLUR_RESOLUTION, BLUR_RESOLUTION);
    gfx.bindTexture(gfx.TEXTURE_2D, source.glTexture);
    gfx.uniform1f(this.locations.blurSlots.offset, 0.0);
    gfx.drawArrays(gfx.TRIANGLES, 0, VERTEX_COUNT);
    gfx.bindTexture(gfx.TEXTURE_2D, null);
    gfx.bindFramebuffer(gfx.FRAMEBUFFER, null);
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.previousTick = performance.now();
    this.frameHandle = requestAnimationFrame(this.tick);
  }

  public stop(): void {
    this.running = false;
    if (this.frameHandle === null) return;
    cancelAnimationFrame(this.frameHandle);
    this.frameHandle = null;
  }

  private transitionProgress(timestamp: number): number {
    if (!this.crossfading) return 1;
    const raw =
      (timestamp - this.blendStartMs) / this.config.transitionDuration;
    const progress = Math.min(1.0, raw);
    if (progress >= 1.0) this.crossfading = false;
    return progress;
  }

  private blendCovers(factor: number): WebGLTexture {
    const gfx = this.webgl;
    gfx.useProgram(this.mixProgram);
    this.bindGeometry();
    gfx.bindFramebuffer(gfx.FRAMEBUFFER, this.blendBuffer.fbo);
    gfx.viewport(0, 0, BLUR_RESOLUTION, BLUR_RESOLUTION);
    this.bindTexture(0, this.frontCover.glTexture);
    gfx.uniform1i(this.locations.blendSlots.first, 0);
    this.bindTexture(1, this.nextCover.glTexture);
    gfx.uniform1i(this.locations.blendSlots.second, 1);
    const eased = 0.5 - 0.5 * Math.cos(factor * Math.PI);
    gfx.uniform1f(this.locations.blendSlots.mix, eased);
    gfx.drawArrays(gfx.TRIANGLES, 0, VERTEX_COUNT);
    this.bindTexture(1, null);
    this.bindTexture(0, null);
    return this.blendBuffer.glTexture;
  }

  private paintFrame(
    time: number,
    timestamp: number = performance.now(),
  ): void {
    if (!this.coverReady) return;
    const gfx = this.webgl;
    const viewW = Math.max(1, this.canvasEl.width);
    const viewH = Math.max(1, this.canvasEl.height);
    this.alignWarpBuffer();

    const progress = this.transitionProgress(timestamp);
    const coverTex =
      this.crossfading && progress < 1.0
        ? this.blendCovers(progress)
        : this.nextCover.glTexture;

    gfx.useProgram(this.warpProgram);
    this.bindGeometry();
    gfx.bindFramebuffer(gfx.FRAMEBUFFER, this.warpBuffer.fbo);
    gfx.viewport(0, 0, this.warpBuffer.width, this.warpBuffer.height);
    this.bindTexture(0, coverTex);
    gfx.uniform1i(this.locations.warpSlots.glTexture, 0);
    gfx.uniform1f(this.locations.warpSlots.time, time);
    gfx.uniform1f(
      this.locations.warpSlots.intensity,
      this.config.warpIntensity,
    );
    gfx.drawArrays(gfx.TRIANGLES, 0, VERTEX_COUNT);

    gfx.useProgram(this.outputProgram);
    this.bindGeometry();
    gfx.bindFramebuffer(gfx.FRAMEBUFFER, null);
    gfx.viewport(0, 0, viewW, viewH);
    this.bindTexture(0, this.warpBuffer.glTexture);
    gfx.uniform1i(this.locations.outputSlots.glTexture, 0);
    gfx.uniform1f(
      this.locations.outputSlots.saturation,
      this.config.saturation,
    );
    gfx.uniform1f(this.locations.outputSlots.dithering, this.config.dithering);
    gfx.uniform1f(this.locations.outputSlots.time, time);
    gfx.uniform1f(this.locations.outputSlots.scale, this.config.scale);
    gfx.uniform2f(this.locations.outputSlots.res, viewW, viewH);
    gfx.drawArrays(gfx.TRIANGLES, 0, VERTEX_COUNT);
  }

  private bindGeometry(): void {
    const gfx = this.webgl;
    gfx.bindBuffer(gfx.ARRAY_BUFFER, this.positionBuffer);
    gfx.enableVertexAttribArray(0);
    gfx.vertexAttribPointer(0, 2, gfx.FLOAT, false, 0, 0);
    gfx.bindBuffer(gfx.ARRAY_BUFFER, this.texCoordBuffer);
    gfx.enableVertexAttribArray(1);
    gfx.vertexAttribPointer(1, 2, gfx.FLOAT, false, 0, 0);
  }

  private buildShader(type: number, source: string): WebGLShader {
    const gfx = this.webgl;
    const shader = gfx.createShader(type);
    if (!shader) throw new Error("Failed to create shader");
    gfx.shaderSource(shader, source);
    gfx.compileShader(shader);
    if (gfx.getShaderParameter(shader, gfx.COMPILE_STATUS)) return shader;
    const info = gfx.getShaderInfoLog(shader);
    gfx.deleteShader(shader);
    throw new Error(`Shader compile error: ${info}`);
  }

  private buildProgram(
    vertexSource: string,
    fragmentSource: string,
  ): WebGLProgram {
    const gfx = this.webgl;
    const vertex = this.buildShader(gfx.VERTEX_SHADER, vertexSource);
    const fragment = this.buildShader(gfx.FRAGMENT_SHADER, fragmentSource);
    const programHandle = requireNonNull(
      gfx.createProgram(),
      "Failed to create program",
    );
    gfx.attachShader(programHandle, vertex);
    gfx.attachShader(programHandle, fragment);
    gfx.bindAttribLocation(programHandle, 0, "a_position");
    gfx.bindAttribLocation(programHandle, 1, "a_texCoord");
    gfx.linkProgram(programHandle);
    if (!gfx.getProgramParameter(programHandle, gfx.LINK_STATUS)) {
      const info = gfx.getProgramInfoLog(programHandle);
      gfx.deleteProgram(programHandle);
      throw new Error(`Program link error: ${info}`);
    }
    gfx.deleteShader(vertex);
    gfx.deleteShader(fragment);
    return programHandle;
  }

  private createStaticBuffer(data: Float32Array): WebGLBuffer {
    const gfx = this.webgl;
    const vertexData = requireNonNull(
      gfx.createBuffer(),
      "Failed to create buffer",
    );
    gfx.bindBuffer(gfx.ARRAY_BUFFER, vertexData);
    gfx.bufferData(gfx.ARRAY_BUFFER, data, gfx.STATIC_DRAW);
    return vertexData;
  }

  private allocateTexture(): WebGLTexture {
    const gfx = this.webgl;
    const glTexture = requireNonNull(
      gfx.createTexture(),
      "Failed to create texture",
    );
    gfx.bindTexture(gfx.TEXTURE_2D, glTexture);
    gfx.texParameteri(gfx.TEXTURE_2D, gfx.TEXTURE_WRAP_S, gfx.CLAMP_TO_EDGE);
    gfx.texParameteri(gfx.TEXTURE_2D, gfx.TEXTURE_WRAP_T, gfx.CLAMP_TO_EDGE);
    gfx.texParameteri(gfx.TEXTURE_2D, gfx.TEXTURE_MIN_FILTER, gfx.LINEAR);
    gfx.texParameteri(gfx.TEXTURE_2D, gfx.TEXTURE_MAG_FILTER, gfx.LINEAR);
    return glTexture;
  }

  private createTarget(width: number, height: number): RenderTarget {
    const gfx = this.webgl;
    const glTexture = this.allocateTexture();
    gfx.texImage2D(
      gfx.TEXTURE_2D,
      0,
      gfx.RGBA,
      width,
      height,
      0,
      gfx.RGBA,
      gfx.UNSIGNED_BYTE,
      null,
    );
    const targetFbo = requireNonNull(
      gfx.createFramebuffer(),
      "Failed to create framebuffer",
    );
    gfx.bindFramebuffer(gfx.FRAMEBUFFER, targetFbo);
    gfx.framebufferTexture2D(
      gfx.FRAMEBUFFER,
      gfx.COLOR_ATTACHMENT0,
      gfx.TEXTURE_2D,
      glTexture,
      0,
    );
    return {
      fbo: targetFbo,
      glTexture: glTexture,
      width: width,
      height: height,
    };
  }

  private destroyTarget(target: RenderTarget): void {
    const gfx = this.webgl;
    gfx.deleteFramebuffer(target.fbo);
    gfx.deleteTexture(target.glTexture);
  }

  public dispose(): void {
    this.stop();
    this.visibilityUnsubscribe();
    const gfx = this.webgl;
    const programs = [
      this.blurProgram,
      this.mixProgram,
      this.tintProgram,
      this.warpProgram,
      this.outputProgram,
    ];
    for (const programHandle of programs) gfx.deleteProgram(programHandle);
    gfx.deleteBuffer(this.positionBuffer);
    gfx.deleteBuffer(this.texCoordBuffer);
    gfx.deleteTexture(this.coverSource);
    const targets = [
      this.pingBuffer,
      this.pongBuffer,
      this.frontCover,
      this.nextCover,
      this.blendBuffer,
      this.warpBuffer,
    ];
    for (const target of targets) this.destroyTarget(target);
  }
}
