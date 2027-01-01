export const SYSTEM_DEFAULT_DEVICE_ID = "default" as const;

export type AudioOutputDevice = {
  readonly deviceId: string;
  readonly groupId: string;
  readonly label: string;
  readonly isSystemDefault: boolean;
};

export type AudioOutputSnapshot = {
  readonly defaultDeviceLabel: string | null;
  readonly defaultFingerprint: string | null;
  readonly devices: AudioOutputDevice[];
};

export type ApplySinkResult = {
  readonly appliedDeviceId: string;
  readonly fellBackToDefault: boolean;
};

interface SinkCapable {
  setSinkId?: (sinkId: string) => Promise<void>;
}

const DEFAULT_PREFIX_RE =
  /^(?:default|по умолчанию|standard|par défaut|predeterminado|predefinito|padrão|domyślne|varsayılan|за замовчуванням)\s*[-–—:]\s*/iu;

export function stripDefaultPrefix(label: string): string {
  return label.replace(DEFAULT_PREFIX_RE, "").trim();
}

const normalizeLabel = (label: string): string =>
  stripDefaultPrefix(label).toLowerCase().replace(/\s+/g, " ").trim();

const isSelectableOutput = (device: MediaDeviceInfo): boolean =>
  device.kind === "audiooutput" &&
  Boolean(device.deviceId) &&
  device.deviceId !== SYSTEM_DEFAULT_DEVICE_ID &&
  device.deviceId !== "communications";

const isDefaultEntry = (device: MediaDeviceInfo): boolean =>
  device.deviceId === SYSTEM_DEFAULT_DEVICE_ID || device.deviceId === "";

const asSink = (value: unknown): SinkCapable | null =>
  value as SinkCapable | null;

export function buildAudioOutputSnapshot(
  rawDevices: readonly MediaDeviceInfo[],
): AudioOutputSnapshot {
  const audioOutputs = rawDevices.filter(
    (entry) => entry.kind === "audiooutput",
  );
  const defaultEntry = audioOutputs.find(isDefaultEntry);
  const defaultDeviceLabel = defaultEntry?.label
    ? stripDefaultPrefix(defaultEntry.label) || null
    : null;
  const defaultGroup = defaultEntry?.groupId || "";
  const defaultNormLabel = defaultDeviceLabel
    ? normalizeLabel(defaultDeviceLabel)
    : "";

  const seenIds = new Set<string>();
  const devices: AudioOutputDevice[] = [];
  let unnamedCount = 0;

  for (const device of audioOutputs) {
    const usable = isSelectableOutput(device) && !seenIds.has(device.deviceId);
    if (!usable) continue;
    seenIds.add(device.deviceId);

    const trimmedLabel = device.label?.trim() ?? "";
    if (!trimmedLabel) unnamedCount += 1;
    const label = trimmedLabel || `Audio output ${unnamedCount}`;
    const sameGroup = Boolean(defaultGroup) && device.groupId === defaultGroup;
    const sameName =
      Boolean(defaultNormLabel && trimmedLabel) &&
      normalizeLabel(trimmedLabel) === defaultNormLabel;
    devices.push({
      deviceId: device.deviceId,
      groupId: device.groupId ?? "",
      label,
      isSystemDefault: sameGroup || sameName,
    });
  }

  let fingerprint: string | null = null;
  if (defaultEntry) {
    const active = devices.find((device) => device.isSystemDefault);
    fingerprint = [active?.deviceId ?? "", defaultGroup, defaultNormLabel].join(
      "|",
    );
  } else if (devices.length > 0) {
    const leader = devices[0]!;
    fingerprint = `${leader.deviceId}|${leader.groupId}|${normalizeLabel(leader.label)}`;
  }

  return { defaultDeviceLabel, defaultFingerprint: fingerprint, devices };
}

const emptySnapshot = (): AudioOutputSnapshot => ({
  defaultDeviceLabel: null,
  defaultFingerprint: null,
  devices: [],
});

export const listAudioOutputDevices =
  async (): Promise<AudioOutputSnapshot> => {
    const media =
      typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
    if (typeof media?.enumerateDevices !== "function") return emptySnapshot();
    try {
      const rawDevices = await media.enumerateDevices();
      return buildAudioOutputSnapshot(rawDevices);
    } catch {
      return emptySnapshot();
    }
  };

export const supportsAudioOutputSelection = (): boolean =>
  typeof HTMLMediaElement !== "undefined" &&
  typeof (HTMLMediaElement.prototype as unknown as SinkCapable).setSinkId ===
    "function";

async function setSinkOnTargets(
  audio: unknown,
  context: unknown,
  sinkId: string,
): Promise<void> {
  const tasks: Promise<void>[] = [];
  for (const candidate of [audio, context]) {
    const target = asSink(candidate);
    if (target && typeof target.setSinkId === "function") {
      tasks.push(target.setSinkId(sinkId));
    }
  }
  if (tasks.length > 0) await Promise.all(tasks);
}

/**
 * Points the audio element and any attached AudioContext at the same output;
 * Chromium routes through the context once a media element source exists.
 */
export async function applyAudioSink(
  audio: HTMLAudioElement | null,
  context: AudioContext | null,
  deviceId: string,
): Promise<ApplySinkResult> {
  const target =
    deviceId && deviceId !== SYSTEM_DEFAULT_DEVICE_ID
      ? deviceId
      : SYSTEM_DEFAULT_DEVICE_ID;
  const sinkId = target === SYSTEM_DEFAULT_DEVICE_ID ? "" : target;

  try {
    await setSinkOnTargets(audio, context, sinkId);
    return { appliedDeviceId: target, fellBackToDefault: false };
  } catch {
    if (!sinkId) {
      return {
        appliedDeviceId: SYSTEM_DEFAULT_DEVICE_ID,
        fellBackToDefault: false,
      };
    }
    await setSinkOnTargets(audio, context, "").catch(() => undefined);
    return {
      appliedDeviceId: SYSTEM_DEFAULT_DEVICE_ID,
      fellBackToDefault: true,
    };
  }
}

export function evaluateOutputChange(
  previous: AudioOutputSnapshot | null,
  next: AudioOutputSnapshot,
  selectedDeviceId: string,
): { shouldPause: boolean; fallbackToDefault: boolean } {
  const noChange = { shouldPause: false, fallbackToDefault: false };
  if (!previous) return noChange;

  const activeId =
    selectedDeviceId && selectedDeviceId !== SYSTEM_DEFAULT_DEVICE_ID
      ? selectedDeviceId
      : SYSTEM_DEFAULT_DEVICE_ID;
  if (activeId === SYSTEM_DEFAULT_DEVICE_ID) {
    const movedDefault =
      previous.defaultFingerprint !== null &&
      previous.defaultFingerprint !== next.defaultFingerprint;
    return { shouldPause: movedDefault, fallbackToDefault: false };
  }

  const listed = next.devices.some((device) => device.deviceId === activeId);
  return listed ? noChange : { shouldPause: true, fallbackToDefault: true };
}
