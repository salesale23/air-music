import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  PitchShifterController,
  type AudioEffectsParams,
} from "./pitchShifter";
import { EQ_PRESETS } from "./equalizer";

type Target = StubNode | StubParam;
class StubParam {
  constructor(
    public owner: StubNode,
    public value: number,
  ) {}
  private assign(next: number): this {
    this.value = next;
    return this;
  }
  setValueAtTime(next: number) {
    return this.assign(next);
  }
  setTargetAtTime(next: number) {
    return this.assign(next);
  }
  linearRampToValueAtTime(next: number) {
    return this.assign(next);
  }
  cancelScheduledValues() {
    return this;
  }
}
class StubNode {
  links = new Set<Target>();
  constructor(
    public context: StubAudioContext,
    public kind: string,
  ) {
    context.nodes.push(this);
  }
  connect(target: Target) {
    this.links.add(target);
    return target;
  }
  disconnect(target?: Target) {
    if (target) this.links.delete(target);
    else this.links.clear();
  }
}
class StubGain extends StubNode {
  gain = new StubParam(this, 1);
  constructor(context: StubAudioContext) {
    super(context, "gain");
  }
}
class StubDelay extends StubNode {
  delayTime = new StubParam(this, 0);
  constructor(context: StubAudioContext) {
    super(context, "delay");
  }
}
class StubBiquad extends StubNode {
  type = "lowpass";
  frequency = new StubParam(this, 350);
  Q = new StubParam(this, 1);
  gain = new StubParam(this, 0);
  constructor(context: StubAudioContext) {
    super(context, "biquad");
  }
}
class StubConvolver extends StubNode {
  normalize = true;
  buffer: unknown = null;
  constructor(context: StubAudioContext) {
    super(context, "convolver");
  }
}
class StubBufferSource extends StubNode {
  loop = false;
  started = false;
  stopped = false;
  buffer: unknown = null;
  constructor(context: StubAudioContext) {
    super(context, "bufferSource");
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
  }
}
class StubAudioContext {
  static instances: StubAudioContext[] = [];
  state: "running" | "suspended" | "closed";
  currentTime: number;
  sampleRate: number;
  destination: StubNode;
  nodes: StubNode[] = [];
  constructor() {
    this.state = "suspended";
    this.currentTime = 0;
    this.sampleRate = 8000;
    this.destination = new StubNode(this, "destination");
    StubAudioContext.instances.push(this);
  }
  async resume() {
    this.state = "running";
  }
  async suspend() {
    this.state = "suspended";
  }
  createGain() {
    return new StubGain(this);
  }
  createDelay() {
    return new StubDelay(this);
  }
  createBiquadFilter() {
    return new StubBiquad(this);
  }
  createConvolver() {
    return new StubConvolver(this);
  }
  createBufferSource() {
    return new StubBufferSource(this);
  }
  createMediaElementSource(mediaElement: HTMLMediaElement) {
    const node = new StubNode(this, "mediaSource");
    Object.assign(node, { mediaElement });
    return node;
  }
  createBuffer(channels: number, length: number, sampleRate: number) {
    const lanes: Float32Array[] = [];
    for (let index = 0; index < channels; index++) {
      lanes.push(new Float32Array(length));
    }
    return {
      numberOfChannels: channels,
      getChannelData: (index: number) => lanes[index],
      sampleRate,
      length,
    };
  }
}
function reachesDestination(context: StubAudioContext): Set<StubNode> {
  const reachable = new Set<StubNode>([context.destination]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const node of context.nodes) {
      if (reachable.has(node)) continue;
      for (const target of node.links) {
        const sink = target instanceof StubParam ? target.owner : target;
        if (!reachable.has(sink)) continue;
        reachable.add(node);
        grew = true;
        break;
      }
    }
  }
  return reachable;
}
function snapshotCost() {
  const context = StubAudioContext.instances[0];
  const live = reachesDestination(context);
  const liveCount = (kind: string) => {
    let total = 0;
    for (const node of context.nodes) {
      if (node.kind === kind && live.has(node)) total += 1;
    }
    return total;
  };
  let runningSources = 0;
  for (const node of context.nodes) {
    const running =
      node instanceof StubBufferSource && node.started && !node.stopped;
    if (running) runningSources += 1;
  }
  return {
    suspended: context.state === "suspended",
    nodesInPath: live.size,
    biquads: liveCount("biquad"),
    delays: liveCount("delay"),
    runningSources,
    convolvers: liveCount("convolver"),
  };
}
const findBassGains = () => {
  const preset = EQ_PRESETS.find((item) => item.id === "bass");
  return preset!.gains;
};
const PITCH_AND_DELAYS = { delays: 4, runningSources: 12 };
const FULLY_NEUTRAL = {
  biquads: 0,
  delays: 0,
  runningSources: 0,
  convolvers: 0,
};
const ALL_EFFECTS = { biquads: 11, runningSources: 12, convolvers: 1 };
const EQ_ONLY = {
  suspended: false,
  biquads: 10,
  runningSources: 0,
  convolvers: 0,
};
const PITCH_ONLY = {
  suspended: false,
  biquads: 0,
  delays: 4,
  runningSources: 12,
  convolvers: 0,
};
const REVERB_ONLY = {
  suspended: false,
  biquads: 1,
  runningSources: 0,
  convolvers: 1,
};
const SUSPENDED_DRY = {
  suspended: true,
  biquads: 0,
  runningSources: 0,
  convolvers: 0,
};
const DRY_ONLY = {
  suspended: false,
  biquads: 0,
  delays: 0,
  runningSources: 0,
  convolvers: 0,
};
const scenario = (name: string, run: () => Promise<void>, timeoutMs: number) =>
  it(name, run, timeoutMs);

describe("audio effects graph idle cost", () => {
  let audioEl: HTMLAudioElement;
  let isPaused: boolean;
  let fx: PitchShifterController;
  const resumePlayback = () => {
    isPaused = false;
    audioEl.dispatchEvent(new Event("play"));
    audioEl.dispatchEvent(new Event("playing"));
  };
  const pausePlayback = () => {
    isPaused = true;
    audioEl.dispatchEvent(new Event("pause"));
  };
  const runTimers = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
  };
  const launch = async (params: AudioEffectsParams = {}) => {
    fx.attach(audioEl);
    resumePlayback();
    fx.update(params);
    await runTimers(5000);
  };
  beforeEach(() => {
    vi.useFakeTimers();
    StubAudioContext.instances = [];
    const win = window as any;
    delete win.__air_audio_context;
    delete win.__air_media_source_node;
    delete win.__air_pitch_graph;
    win.AudioContext = StubAudioContext;
    audioEl = document.createElement("audio");
    isPaused = true;
    Object.defineProperty(audioEl, "paused", { get: () => isPaused });
    fx = new PitchShifterController();
  });
  afterEach(() => {
    vi.useRealTimers();
    delete (window as any).AudioContext;
  });
  scenario(
    "neutral playing keeps only the dry path running",
    async () => {
      await launch();
      expect(snapshotCost()).toMatchObject(DRY_ONLY);
    },
    20_000,
  );
  scenario(
    "neutral paused suspends the context after the fade",
    async () => {
      await launch();
      pausePlayback();
      await runTimers(5000);
      expect(snapshotCost()).toMatchObject(SUSPENDED_DRY);
    },
    20_000,
  );
  scenario(
    "resumes the context as soon as playback starts again",
    async () => {
      await launch();
      pausePlayback();
      await runTimers(5000);
      resumePlayback();
      expect(StubAudioContext.instances[0].state).toBe("running");
    },
    20_000,
  );
  scenario(
    "reverb on connects only the convolver branch",
    async () => {
      await launch({ isReverbEnabled: true, reverbLevel: 0.35 });
      expect(snapshotCost()).toMatchObject(REVERB_ONLY);
    },
    20_000,
  );
  scenario(
    "pitch on starts the shifter only while needed",
    async () => {
      await launch({ isPitchLinked: false, pitchSemitones: 3 });
      expect(snapshotCost()).toMatchObject(PITCH_ONLY);
    },
    20_000,
  );
  scenario(
    "eq on inserts the biquad chain",
    async () => {
      await launch({ isEqEnabled: true, eqGains: findBassGains() });
      expect(snapshotCost()).toMatchObject(EQ_ONLY);
    },
    20_000,
  );
  scenario(
    "tears effects down again when they go back to neutral",
    async () => {
      await launch({
        isReverbEnabled: true,
        reverbLevel: 0.5,
        isPitchLinked: false,
        pitchSemitones: -4,
        isEqEnabled: true,
        eqGains: findBassGains(),
      });
      expect(snapshotCost()).toMatchObject(ALL_EFFECTS);
      fx.update({});
      await runTimers(5000);
      expect(snapshotCost()).toMatchObject(FULLY_NEUTRAL);
      fx.update({ isPitchLinked: false, pitchSemitones: 2 });
      await runTimers(5000);
      expect(snapshotCost()).toMatchObject(PITCH_AND_DELAYS);
    },
    20_000,
  );
  scenario(
    "keeps a re-enabled effect when toggled back before teardown",
    async () => {
      await launch({ isReverbEnabled: true, reverbLevel: 0.4 });
      fx.update({});
      fx.update({ isReverbEnabled: true, reverbLevel: 0.4 });
      await runTimers(5000);
      expect(snapshotCost().convolvers).toBe(1);
    },
    20_000,
  );
  scenario(
    "drives the same gains as before when effects are on",
    async () => {
      const gains = findBassGains();
      await launch({
        isReverbEnabled: true,
        reverbLevel: 0.35,
        isPitchLinked: false,
        pitchSemitones: 3,
        isEqEnabled: true,
        eqGains: gains,
      });
      const graph = (window as any).__air_pitch_graph;
      expect(graph.eqBypassGain.gain.value).toBe(0);
      expect(graph.eqChainGain.gain.value).toBe(1);
      expect(
        graph.eqFilters.map((filter: StubBiquad) => filter.gain.value),
      ).toEqual(gains);
      expect(graph.convolver.buffer).not.toBeNull();
      expect(graph.reverbWetGain.gain.value).toBeCloseTo(0.35);
      expect(graph.reverbSendGain.gain.value).toBe(1);
      expect(graph.pitchWetGain.gain.value).toBe(1);
      expect(graph.pitchDryGain.gain.value).toBe(0);
    },
    20_000,
  );
  scenario(
    "lets the reverb tail ring out before suspending",
    async () => {
      await launch({ isReverbEnabled: true, reverbLevel: 0.35 });
      pausePlayback();
      await runTimers(1000);
      expect(snapshotCost().suspended).toBe(false);
      await runTimers(5000);
      expect(snapshotCost().suspended).toBe(true);
    },
    20_000,
  );
  scenario(
    "goes back to sleep when effects change while paused",
    async () => {
      await launch();
      pausePlayback();
      await runTimers(5000);
      fx.resumeContext();
      expect(snapshotCost().suspended).toBe(false);
      await runTimers(5000);
      expect(snapshotCost().suspended).toBe(true);
    },
    20_000,
  );
});
