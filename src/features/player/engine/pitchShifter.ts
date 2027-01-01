import {
  EQ_BANDS,
  EQ_BAND_Q,
  FLAT_EQ,
  eqPreampDb,
  isEqActive,
} from "./equalizer";

/**
 * Web Audio effects fxGraph attached to the shared targetAudio element: granular
 * pitch shifter, convolution reverb and 10-band EQ. Each stage connects on
 * demand and is torn down shortly after it goes idle; the fxGraph is cached on
 * the window and element so hot reloads can reuse it.
 */
const GRAIN_SECONDS = 0.038;
const TAP_COUNT = 4;
const GRAPH_SCHEMA = 2;
const TEARDOWN_DELAY_MS = 200;
const IDLE_SUSPEND_DELAY_MS = 400;
const REVERB_SUSPEND_DELAY_MS = 3000;
const SMOOTHING_TC = 0.012;

type SinkableContext = AudioContext & {
  setSinkId?: (sinkId: string) => Promise<void>;
};
type EffectBranch = "pitch" | "reverb" | "eq";

function makeGain(audioCtx: AudioContext, initial: number): GainNode {
  const node = audioCtx.createGain();
  node.gain.value = initial;
  return node;
}

function loopBuffer(
  audioCtx: AudioContext,
  buffer: AudioBuffer,
  at: number,
): AudioBufferSourceNode {
  const player = audioCtx.createBufferSource();
  player.buffer = buffer;
  player.loop = true;
  player.start(at);
  return player;
}

/** One delay tap of the granular shifter: Hann window over the delay time drives its gain. */
class GranularTap {
  readonly delay: DelayNode;
  readonly tapGain: GainNode;
  readonly depthGain: GainNode;
  readonly upGain: GainNode;
  readonly downGain: GainNode;
  private running: AudioBufferSourceNode[] = [];

  constructor(
    audioCtx: AudioContext,
    clips: { hann: AudioBuffer; rampDown: AudioBuffer; rampUp: AudioBuffer },
    startAt: number,
  ) {
    this.delay = audioCtx.createDelay(1.0);
    this.tapGain = makeGain(audioCtx, 0.0);
    this.upGain = makeGain(audioCtx, 0.0);
    this.downGain = makeGain(audioCtx, 0.0);
    this.depthGain = makeGain(audioCtx, 0.0);

    const windowSource = loopBuffer(audioCtx, clips.hann, startAt);
    windowSource.connect(this.tapGain.gain);

    const risingSource = loopBuffer(audioCtx, clips.rampDown, startAt);
    risingSource.connect(this.upGain);
    const fallingSource = loopBuffer(audioCtx, clips.rampUp, startAt);
    fallingSource.connect(this.downGain);

    this.upGain.connect(this.depthGain);
    this.downGain.connect(this.depthGain);
    this.depthGain.connect(this.delay.delayTime);
    this.running = [windowSource, risingSource, fallingSource];
  }

  wire(input: GainNode, output: GainNode): void {
    input.connect(this.delay);
    this.delay.connect(this.tapGain);
    this.tapGain.connect(output);
  }

  aim(depth: number, sweepingUp: boolean, atTime: number): void {
    this.upGain.gain.setValueAtTime(sweepingUp ? 1 : 0, atTime);
    this.downGain.gain.setValueAtTime(sweepingUp ? 0 : 1, atTime);
    this.depthGain.gain.setTargetAtTime(depth, atTime, SMOOTHING_TC);
  }

  release(): void {
    for (const source of this.running) {
      try {
        source.stop();
      } catch {
        /* source already stopped */
      }
      source.disconnect();
    }
    this.running = [];
    const nodes = [
      this.delay,
      this.tapGain,
      this.depthGain,
      this.upGain,
      this.downGain,
    ];
    for (const effectNode of nodes) {
      effectNode.disconnect();
    }
  }
}

type StartTimestamp = number;

/** Phase-spread granular pitch shifter built from NUM_TAPS Hann-windowed delay taps. */
class HannGranularShifter {
  public readonly input: GainNode;
  public readonly output: GainNode;
  public readonly startTime: StartTimestamp;
  private readonly audioCtx: AudioContext;
  private taps: GranularTap[] = [];

  constructor(audioCtx: AudioContext) {
    this.audioCtx = audioCtx;
    this.input = audioCtx.createGain();
    this.output = makeGain(audioCtx, 0.5);

    const grainLength = Math.max(
      1,
      Math.floor(GRAIN_SECONDS * audioCtx.sampleRate),
    );
    const curve = (sample: (index: number, length: number) => number) => {
      const buffer = audioCtx.createBuffer(1, grainLength, audioCtx.sampleRate);
      const channel = buffer.getChannelData(0);
      for (let index = 0; index < grainLength; index++) {
        channel[index] = sample(index, grainLength);
      }
      return buffer;
    };
    const clips = {
      hann: curve((i, len) => Math.sin((Math.PI * i) / len) ** 2),
      rampDown: curve((i, len) => (len - 1 - i) / len),
      rampUp: curve((i, len) => i / len),
    };

    const origin = audioCtx.currentTime + 0.04;
    this.startTime = origin;
    for (let tapIndex = 0; tapIndex < TAP_COUNT; tapIndex++) {
      const offset = (tapIndex * GRAIN_SECONDS) / TAP_COUNT;
      const tap = new GranularTap(audioCtx, clips, origin + offset);
      tap.wire(this.input, this.output);
      this.taps.push(tap);
    }
  }

  public applyOffset(pitchShiftAmount: number): void {
    const atTime = this.audioCtx.currentTime;
    if (Math.abs(pitchShiftAmount) < 0.02) {
      for (const tap of this.taps) {
        tap.depthGain.gain.setTargetAtTime(0, atTime, SMOOTHING_TC);
      }
      return;
    }
    const slope = Math.abs(1 - 2 ** (pitchShiftAmount / 12));
    const depth = Math.min(0.035, slope * GRAIN_SECONDS);
    const sweepingUp = pitchShiftAmount > 0;
    for (const tap of this.taps) tap.aim(depth, sweepingUp, atTime);
  }

  public release(): void {
    for (const tap of this.taps) tap.release();
    this.taps = [];
    this.input.disconnect();
    this.output.disconnect();
  }
}

/** Stereo decaying-noise impulse with a short attack and progressive low-pass damping. */
function createReverbImpulseResponse(audioCtx: AudioContext): AudioBuffer {
  const durationSeconds = 2.8;
  const decaySeconds = 2.4;
  const frameCount = Math.floor(audioCtx.sampleRate * durationSeconds);
  const impulse = audioCtx.createBuffer(2, frameCount, audioCtx.sampleRate);
  const lanes = [impulse.getChannelData(0), impulse.getChannelData(1)];
  const lowpass = [0, 0];
  let peak = 0;

  for (let frame = 0; frame < frameCount; frame++) {
    const seconds = frame / audioCtx.sampleRate;
    const attack = Math.min(1.0, seconds / 0.015);
    const envelope = attack * Math.exp((-2.5 * seconds) / decaySeconds);
    const damping = Math.max(0.15, 0.75 - 0.45 * (seconds / durationSeconds));
    for (let lane = 0; lane < 2; lane++) {
      const white = Math.random() * 2 - 1;
      lowpass[lane] += damping * (white - lowpass[lane]);
      const sample = lowpass[lane] * envelope;
      lanes[lane][frame] = sample;
      const level = Math.abs(sample);
      if (level > peak) peak = level;
    }
  }

  if (peak > 0) {
    const scale = 0.95 / peak;
    for (const lane of lanes) {
      for (let frame = 0; frame < frameCount; frame++) lane[frame] *= scale;
    }
  }
  return impulse;
}

type GainStage = GainNode;
type ConvolverStage = ConvolverNode;
type FilterStage = BiquadFilterNode;
type SemitoneOffset = number;
type FlagOption = boolean;
type AudioContextConstructor = typeof AudioContext;
type SharedAudioElement = HTMLAudioElement;
type SharedAudioContext = AudioContext;
type SharedMediaSource = MediaElementAudioSourceNode;
type EffectsOwnerRef = PitchShifterCore;
type EffectsListenerList = [string, EventListener][];
type ReusableAudioContext = AudioContext | null;
type AttachedFlag = boolean;

interface EffectsGraphNodes {
  schemaVersion: number;
  audioCtx: AudioContext;
  mediaSource: MediaElementAudioSourceNode;
  pitchDryGain: GainStage;
  pitchWetGain: GainStage;
  pitchBus: GainNode;
  granular: HannGranularShifter | null;
  dryMaster: GainNode;
  masterBus: GainNode;
  reverbSendGain: GainStage;
  convolver: ConvolverStage;
  reverbHighPass: FilterStage;
  reverbWetGain: GainStage;
  reverbLive: boolean;
  eqInputGain: GainNode;
  eqFilters: FilterStage[];
  eqChainGain: GainNode;
  eqBypassGain: GainStage;
  eqLive: boolean;
  teardownTimers: Record<EffectBranch, ReturnType<typeof setTimeout> | null>;
}

interface AudioEffectsParamsData {
  pitchSemitones?: SemitoneOffset;
  isPitchLinked?: FlagOption;
  isReverbEnabled?: FlagOption;
  reverbLevel?: number;
  isEqEnabled?: boolean;
  eqGains?: number[];
}
export type AudioEffectsParams = AudioEffectsParamsData;

interface LegacyEffectsGraph extends Partial<EffectsGraphNodes> {
  dryGain?: AudioNode;
  wetGain?: AudioNode;
  outputGain?: AudioNode;
}

interface AudioHostWindow extends Window {
  webkitAudioContext?: AudioContextConstructor;
  __air_audio?: SharedAudioElement;
  __air_audio_context?: SharedAudioContext;
  __air_media_source_node?: SharedMediaSource;
  __air_pitch_graph?: EffectsGraphNodes | LegacyEffectsGraph;
}

interface AudioHostElement extends HTMLAudioElement {
  __air_source_node?: SharedMediaSource;
  __air_pitch_graph?: EffectsGraphNodes | LegacyEffectsGraph;
  __air_effects_owner?: EffectsOwnerRef;
  __air_effects_listeners?: EffectsListenerList;
}

function dropTeardown(fxGraph: EffectsGraphNodes, branch: EffectBranch): void {
  const pending = fxGraph.teardownTimers[branch];
  if (pending === null) return;
  clearTimeout(pending);
  fxGraph.teardownTimers[branch] = null;
}

function queueTeardown(
  fxGraph: EffectsGraphNodes,
  branch: EffectBranch,
  teardown: () => void,
): void {
  if (fxGraph.teardownTimers[branch] !== null) return;
  fxGraph.teardownTimers[branch] = setTimeout(() => {
    fxGraph.teardownTimers[branch] = null;
    try {
      teardown();
    } catch {
      /* branch already gone */
    }
  }, TEARDOWN_DELAY_MS);
}

function applyPitchStage(
  fxGraph: EffectsGraphNodes,
  active: boolean,
  pitchShiftAmount: number,
  atTime: number,
): void {
  if (!active) {
    fxGraph.pitchDryGain.gain.setTargetAtTime(1.0, atTime, 0.015);
    fxGraph.pitchWetGain.gain.setTargetAtTime(0, atTime, 0.015);
    if (!fxGraph.granular) return;
    fxGraph.granular.applyOffset(0);
    queueTeardown(fxGraph, "pitch", () => {
      const granular = fxGraph.granular;
      if (!granular) return;
      fxGraph.granular = null;
      granular.release();
      fxGraph.mediaSource.disconnect(fxGraph.pitchWetGain);
      fxGraph.pitchWetGain.disconnect();
    });
    return;
  }

  dropTeardown(fxGraph, "pitch");
  if (!fxGraph.granular) {
    const granular = new HannGranularShifter(fxGraph.audioCtx);
    fxGraph.mediaSource.connect(fxGraph.pitchWetGain);
    fxGraph.pitchWetGain.connect(granular.input);
    granular.output.connect(fxGraph.pitchBus);
    fxGraph.granular = granular;
  }
  fxGraph.granular.applyOffset(pitchShiftAmount);
  const at = Math.max(atTime, fxGraph.granular.startTime);
  fxGraph.pitchDryGain.gain.setTargetAtTime(0, at, 0.015);
  fxGraph.pitchWetGain.gain.setTargetAtTime(1.0, at, 0.015);
}

function applyReverbStage(
  fxGraph: EffectsGraphNodes,
  wet: number,
  atTime: number,
): void {
  if (wet <= 0) {
    fxGraph.reverbWetGain.gain.setTargetAtTime(0, atTime, 0.02);
    if (!fxGraph.reverbLive) return;
    queueTeardown(fxGraph, "reverb", () => {
      if (!fxGraph.reverbLive) return;
      fxGraph.reverbLive = false;
      fxGraph.pitchBus.disconnect(fxGraph.reverbSendGain);
      fxGraph.reverbWetGain.disconnect(fxGraph.masterBus);
    });
    return;
  }

  dropTeardown(fxGraph, "reverb");
  if (!fxGraph.reverbLive) {
    if (!fxGraph.convolver.buffer) {
      fxGraph.convolver.buffer = createReverbImpulseResponse(fxGraph.audioCtx);
    }
    fxGraph.reverbWetGain.gain.cancelScheduledValues(atTime);
    fxGraph.reverbWetGain.gain.setValueAtTime(0, atTime);
    fxGraph.pitchBus.connect(fxGraph.reverbSendGain);
    fxGraph.reverbWetGain.connect(fxGraph.masterBus);
    fxGraph.reverbLive = true;
  }
  fxGraph.reverbWetGain.gain.setTargetAtTime(wet, atTime, 0.02);
}

function applyEqStage(
  fxGraph: EffectsGraphNodes,
  active: boolean,
  bandGains: number[],
  atTime: number,
): void {
  if (active) {
    dropTeardown(fxGraph, "eq");
    if (!fxGraph.eqLive) {
      fxGraph.masterBus.connect(fxGraph.eqInputGain);
      fxGraph.eqChainGain.connect(fxGraph.audioCtx.destination);
      fxGraph.eqLive = true;
    }
  }

  fxGraph.eqFilters.forEach((filter, index) => {
    filter.gain.setTargetAtTime(bandGains[index] ?? 0, atTime, 0.02);
  });
  fxGraph.eqInputGain.gain.setTargetAtTime(
    Math.pow(10, eqPreampDb(bandGains) / 20),
    atTime,
    0.02,
  );
  fxGraph.eqChainGain.gain.setTargetAtTime(active ? 1 : 0, atTime, 0.02);
  fxGraph.eqBypassGain.gain.setTargetAtTime(active ? 0 : 1, atTime, 0.02);

  if (active || !fxGraph.eqLive) return;
  queueTeardown(fxGraph, "eq", () => {
    if (!fxGraph.eqLive) return;
    fxGraph.eqLive = false;
    fxGraph.masterBus.disconnect(fxGraph.eqInputGain);
    fxGraph.eqChainGain.disconnect(fxGraph.audioCtx.destination);
  });
}

function disconnectQuietly(nodes: Array<AudioNode | undefined>): void {
  for (const node of nodes) {
    try {
      node?.disconnect();
    } catch {
      /* already disconnected */
    }
  }
}

function disposeStaleGraph(fxGraph: LegacyEffectsGraph): void {
  const timers = Object.values(fxGraph.teardownTimers ?? {});
  for (const pendingTimer of timers) {
    if (pendingTimer) {
      clearTimeout(pendingTimer as ReturnType<typeof setTimeout>);
    }
  }
  try {
    fxGraph.granular?.release();
  } catch {
    /* stale shifter */
  }
  disconnectQuietly([
    fxGraph.granular?.output,
    fxGraph.mediaSource,
    fxGraph.dryGain,
    fxGraph.wetGain,
    fxGraph.outputGain,
    fxGraph.pitchDryGain,
    fxGraph.pitchWetGain,
    fxGraph.pitchBus,
    fxGraph.dryMaster,
    fxGraph.masterBus,
    fxGraph.reverbSendGain,
    fxGraph.convolver,
    fxGraph.reverbHighPass,
    fxGraph.reverbWetGain,
    fxGraph.eqInputGain,
    ...(fxGraph.eqFilters ?? []),
    fxGraph.eqChainGain,
    fxGraph.eqBypassGain,
  ]);
}

function buildGraph(
  audioCtx: AudioContext,
  mediaSource: MediaElementAudioSourceNode,
): EffectsGraphNodes {
  const pitchDryGain = makeGain(audioCtx, 1.0);
  const pitchWetGain = makeGain(audioCtx, 0.0);
  const pitchBus = makeGain(audioCtx, 1.0);
  const dryMaster = makeGain(audioCtx, 1.0);
  const masterBus = makeGain(audioCtx, 1.0);
  mediaSource.connect(pitchDryGain);
  pitchDryGain.connect(pitchBus);
  pitchBus.connect(dryMaster);
  dryMaster.connect(masterBus);

  const reverbSendGain = makeGain(audioCtx, 1.0);
  const convolverNode = audioCtx.createConvolver();
  convolverNode.normalize = true;
  const reverbHighPass = audioCtx.createBiquadFilter();
  reverbHighPass.type = "highpass";
  reverbHighPass.frequency.value = 120;
  reverbHighPass.Q.value = 0.7;
  const reverbWetGain = makeGain(audioCtx, 0.0);
  reverbSendGain.connect(convolverNode);
  convolverNode.connect(reverbHighPass);
  reverbHighPass.connect(reverbWetGain);

  const eqInputGain = makeGain(audioCtx, 1.0);
  const lastBand = EQ_BANDS.length - 1;
  const eqFilters = EQ_BANDS.map((frequency, index) => {
    const biquad = audioCtx.createBiquadFilter();
    if (index === 0) biquad.type = "lowshelf";
    else if (index === lastBand) biquad.type = "highshelf";
    else biquad.type = "peaking";
    biquad.frequency.value = frequency;
    biquad.Q.value = EQ_BAND_Q;
    biquad.gain.value = 0;
    return biquad;
  });
  const eqChainGain = makeGain(audioCtx, 0.0);
  const eqBypassGain = makeGain(audioCtx, 1.0);

  let tail: AudioNode = eqInputGain;
  for (const stageFilter of eqFilters) {
    tail.connect(stageFilter);
    tail = stageFilter;
  }
  tail.connect(eqChainGain);
  masterBus.connect(eqBypassGain);
  eqBypassGain.connect(audioCtx.destination);

  return {
    schemaVersion: GRAPH_SCHEMA,
    audioCtx,
    mediaSource,
    pitchDryGain,
    pitchWetGain,
    pitchBus,
    granular: null,
    dryMaster,
    masterBus,
    reverbSendGain,
    convolver: convolverNode,
    reverbHighPass,
    reverbWetGain,
    reverbLive: false,
    eqInputGain,
    eqFilters,
    eqChainGain,
    eqBypassGain,
    eqLive: false,
    teardownTimers: { pitch: null, reverb: null, eq: null },
  };
}

function isReusableGraph(
  candidate: EffectsGraphNodes | LegacyEffectsGraph | undefined,
  mediaSource: MediaElementAudioSourceNode,
): candidate is EffectsGraphNodes {
  if (!candidate || candidate.schemaVersion !== GRAPH_SCHEMA) return false;
  if (candidate.mediaSource !== mediaSource) return false;
  const required = [
    candidate.convolver,
    candidate.reverbWetGain,
    candidate.reverbSendGain,
    candidate.pitchBus,
    candidate.masterBus,
    candidate.dryMaster,
    candidate.eqInputGain,
    candidate.eqChainGain,
    candidate.eqBypassGain,
  ];
  const wired = required.every((node) => Boolean(node));
  return wired && candidate.eqFilters?.length === EQ_BANDS.length;
}

interface ResolvedEffects {
  pitchShiftAmount: number;
  linked: boolean;
  reverbEnabled: boolean;
  reverbLevel: number;
  eqEnabled: boolean;
  eqGains: number[];
}

function resolveEffects(
  semitonesOrParams: number | AudioEffectsParams,
  linkedOverride?: boolean,
  reverbOverride?: boolean,
  levelOverride?: number,
): ResolvedEffects {
  if (typeof semitonesOrParams === "object" && semitonesOrParams !== null) {
    return {
      pitchShiftAmount: semitonesOrParams.pitchSemitones ?? 0,
      linked: semitonesOrParams.isPitchLinked ?? true,
      reverbEnabled: semitonesOrParams.isReverbEnabled ?? false,
      reverbLevel: semitonesOrParams.reverbLevel ?? 0.35,
      eqEnabled: semitonesOrParams.isEqEnabled ?? false,
      eqGains: semitonesOrParams.eqGains ?? FLAT_EQ,
    };
  }
  return {
    pitchShiftAmount:
      typeof semitonesOrParams === "number" ? semitonesOrParams : 0,
    linked: linkedOverride ?? true,
    reverbEnabled: reverbOverride ?? false,
    reverbLevel: levelOverride ?? 0.35,
    eqEnabled: false,
    eqGains: FLAT_EQ,
  };
}

class PitchShifterCore {
  private audioCtx: AudioContext | null = null;
  private effects: EffectsGraphNodes | null = null;
  private element: HTMLAudioElement | null = null;
  private connected = false;
  private suspendHandle: ReturnType<typeof setTimeout> | null = null;
  private sinkPreference = "";

  public getContext(): ReusableAudioContext {
    return this.audioCtx;
  }

  public setPreferredSinkId(targetSinkId: string): void {
    const normalized =
      !targetSinkId || targetSinkId === "default" ? "" : targetSinkId;
    this.sinkPreference = normalized;
    const audioCtx = this.audioCtx as SinkableContext | null;
    if (audioCtx && typeof audioCtx.setSinkId === "function") {
      void audioCtx.setSinkId(normalized).catch(() => undefined);
    }
  }

  private applyPreferredSink(audioCtx: AudioContext): void {
    if (!this.sinkPreference) return;
    const sinkCtx = audioCtx as SinkableContext;
    if (typeof sinkCtx.setSinkId !== "function") return;
    void sinkCtx.setSinkId(this.sinkPreference).catch(() => undefined);
  }

  public attach(targetAudio: HTMLAudioElement): void {
    if (typeof window === "undefined") {
      return;
    }
    const hostWindow = window as AudioHostWindow;
    try {
      const AudioCtor = window.AudioContext || hostWindow.webkitAudioContext;
      if (!AudioCtor) return;
      const audioCtx = hostWindow.__air_audio_context ?? new AudioCtor();
      hostWindow.__air_audio_context = audioCtx;
      this.audioCtx = audioCtx;
      this.applyPreferredSink(audioCtx);

      const mediaEl = targetAudio as AudioHostElement;
      let mediaSource = mediaEl.__air_source_node;
      if (!mediaSource) {
        const shared = hostWindow.__air_media_source_node;
        if (shared && shared.mediaElement === targetAudio) {
          mediaSource = shared;
          mediaEl.__air_source_node = shared;
        } else {
          try {
            mediaSource = audioCtx.createMediaElementSource(targetAudio);
            mediaEl.__air_source_node = mediaSource;
            hostWindow.__air_media_source_node = mediaSource;
          } catch (sourceError: unknown) {
            if (!hostWindow.__air_media_source_node) throw sourceError;
            mediaSource = hostWindow.__air_media_source_node;
            mediaEl.__air_source_node = mediaSource;
          }
        }
      }
      if (!mediaSource) return;

      const existing =
        mediaEl.__air_pitch_graph || hostWindow.__air_pitch_graph;
      let fxGraph: EffectsGraphNodes;
      if (isReusableGraph(existing, mediaSource)) {
        fxGraph = existing;
      } else {
        if (existing) disposeStaleGraph(existing);
        delete mediaEl.__air_pitch_graph;
        delete hostWindow.__air_pitch_graph;
        try {
          mediaSource.disconnect();
        } catch {
          /* old wiring */
        }
        fxGraph = buildGraph(audioCtx, mediaSource);
        mediaEl.__air_pitch_graph = fxGraph;
        hostWindow.__air_pitch_graph = fxGraph;
      }

      this.audioCtx = fxGraph.audioCtx;
      this.effects = fxGraph;
      this.element = targetAudio;
      this.connected = true;
      this.wirePlaybackListeners(targetAudio);
      this.resumeContext();
    } catch (error) {
      console.error("[AudioEffects] Failed to attach to audio element:", error);
      this.connected = false;
    }
  }

  public isAttached(): AttachedFlag {
    return this.connected;
  }

  public resumeContext = (): void => {
    this.cancelSuspendTimer();
    const audioCtx = this.audioCtx;
    if (audioCtx && audioCtx.state === "suspended") {
      void audioCtx
        .resume()
        .catch((error) =>
          console.warn("[AudioEffects] AudioContext resume failed:", error),
        );
    }
    if (this.element?.paused) this.queueSuspend();
  };

  private wirePlaybackListeners(targetAudio: HTMLAudioElement): void {
    const mediaEl = targetAudio as AudioHostElement;
    if (mediaEl.__air_effects_owner === this) return;
    for (const [eventName, listener] of mediaEl.__air_effects_listeners ?? []) {
      targetAudio.removeEventListener(eventName, listener);
    }
    const wake = () => this.resumeOnPlayback();
    const rest = () => this.queueSuspend();
    const listeners: EffectsListenerList = [
      ["play", wake],
      ["playing", wake],
      ["pause", rest],
      ["ended", rest],
    ];
    for (const [eventName, listener] of listeners) {
      targetAudio.addEventListener(eventName, listener);
    }
    mediaEl.__air_effects_listeners = listeners;
    mediaEl.__air_effects_owner = this;
  }

  private resumeOnPlayback(): void {
    this.cancelSuspendTimer();
    const audioCtx = this.audioCtx;
    if (audioCtx && audioCtx.state === "suspended")
      void audioCtx.resume().catch(() => {});
  }

  private cancelSuspendTimer(): void {
    if (this.suspendHandle === null) return;
    clearTimeout(this.suspendHandle);
    this.suspendHandle = null;
  }

  private queueSuspend(): void {
    this.cancelSuspendTimer();
    const targetAudio = this.element;
    const audioCtx = this.audioCtx;
    if (!targetAudio || !audioCtx || !targetAudio.paused) return;
    const delayMs = this.effects?.reverbLive
      ? REVERB_SUSPEND_DELAY_MS
      : IDLE_SUSPEND_DELAY_MS;
    this.suspendHandle = setTimeout(() => {
      this.suspendHandle = null;
      if (targetAudio.paused && audioCtx.state === "running") {
        void audioCtx.suspend().catch(() => {});
      }
    }, delayMs);
  }

  public update(
    semitonesOrParams: number | AudioEffectsParams,
    linkedOverride?: boolean,
    reverbOverride?: boolean,
    levelOverride?: number,
  ): void {
    if (!this.connected || !this.audioCtx || !this.effects) {
      const hasWindow = typeof window !== "undefined";
      if (hasWindow) {
        const hostWindow = window as AudioHostWindow;
        const domAudio =
          typeof document !== "undefined"
            ? (document.getElementById("air-audio") as HTMLAudioElement | null)
            : null;
        const targetAudio = hostWindow.__air_audio || domAudio;
        if (targetAudio) this.attach(targetAudio);
      }
      if (!this.connected || !this.audioCtx || !this.effects) return;
    }
    this.resumeContext();

    const fxGraph = this.effects;
    const params = resolveEffects(
      semitonesOrParams,
      linkedOverride,
      reverbOverride,
      levelOverride,
    );
    const atTime = this.audioCtx.currentTime;

    const pitchActive =
      !params.linked && Math.abs(params.pitchShiftAmount) >= 0.05;
    applyPitchStage(fxGraph, pitchActive, params.pitchShiftAmount, atTime);

    const reverbWet =
      params.reverbEnabled && params.reverbLevel > 0.01
        ? Math.min(1.2, Math.max(0, params.reverbLevel))
        : 0;
    applyReverbStage(fxGraph, reverbWet, atTime);

    const eqActive = isEqActive(params.eqEnabled, params.eqGains);
    applyEqStage(
      fxGraph,
      eqActive,
      eqActive ? params.eqGains : FLAT_EQ,
      atTime,
    );
  }
}

export { PitchShifterCore as PitchShifterController };

export const pitchShifter = new PitchShifterCore();

if (import.meta.hot) {
  import.meta.hot.accept();
}
