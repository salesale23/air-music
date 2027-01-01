// Player runtime, engine helpers and audio output utilities.
export { playerRuntime } from "./engine/playerRuntime";
export type { PlayerNerdStats } from "./engine/playerRuntime";

export { playerEngine } from "./engine/playerEngine";
export type {
  PlayerStatus,
  PlayerStatus as PlaybackStatus,
} from "./engine/playerEngine";

export { toVolumeGain, toVolumeLevel } from "./engine/volume";

export {
  listAudioOutputDevices,
  supportsAudioOutputSelection,
  SYSTEM_DEFAULT_DEVICE_ID,
} from "./engine/audioOutput";
export type {
  AudioOutputDevice,
  AudioOutputSnapshot,
} from "./engine/audioOutput";

export {
  isRadioContext,
  isWaveContext,
  nextRepeatMode,
} from "./engine/radioMode";

// Store state, hooks and shared types.
export { usePlayerStore } from "./store/playerStore";
export type {
  AccentVariant,
  AudioQuality,
  MiniPlayerStyle,
  TrackDoubleClickBehavior,
  DefaultPlaybackContext,
  RepeatMode,
} from "./store/playerStore";
export { useHiddenStore } from "./store/hiddenStore";

export { usePlayerState } from "./hooks/usePlayerState";
export { useAppIconSync } from "./hooks/useAppIconSync";
export { useSongMenuItems } from "./hooks/useSongMenuItems";
export type { SongMenuContext } from "./hooks/useSongMenuItems";

// Player screens and pickers.
export { FullscreenPlayer, default as PlayerPage } from "./ui/FullscreenPlayer";
export type { FullscreenPlayerProps } from "./ui/FullscreenPlayer";
export { PlayerUiElements } from "./ui/PlayerUiElements";
export { KawarpWrapper } from "./ui/KawarpWrapper";
export { default as SongCard } from "./ui/SongCard";
export type { SongCardProps } from "./ui/SongCard";
export { default as SongCardWithMenu } from "./ui/SongCardWithMenu";
export type { SongCardWithMenuProps } from "./ui/SongCardWithMenu";
export { VolumePicker } from "./ui/VolumePicker";
export type { VolumePickerProps } from "./ui/VolumePicker";
export { SpeedPitchPicker } from "./ui/SpeedPitchPicker";
export type { SpeedPitchPickerProps } from "./ui/SpeedPitchPicker";
