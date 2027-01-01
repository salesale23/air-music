import { useEffect, useRef, useState } from "react";

const AUDIO_EXTENSION = /\.(mp3|flac|m4a|aac|ogg|opus|wav|webm)$/i;

// drag payload tokens and window event names
const FILE_LIST_TYPE = "Files";
const FILE_KIND = "file";
const COPY_EFFECT = "copy";
const ENTER_EVENT = "dragenter";
const OVER_EVENT = "dragover";
const LEAVE_EVENT = "dragleave";
const DROP_EVENT = "drop";

function carriesFiles(event: DragEvent): boolean {
  const types = Array.from(event.dataTransfer?.types ?? []);
  return types.includes(FILE_LIST_TYPE);
}

function draggedFileCount(event: DragEvent): number {
  const items = Array.from(event.dataTransfer?.items ?? []);
  return items.filter((item) => item.kind === FILE_KIND).length;
}

export function isAudioFile(file: File): boolean {
  return AUDIO_EXTENSION.test(file.name);
}

export function useAudioFileDrop(onDrop: (files: File[]) => void) {
  const [dragging, setDragging] = useState(false);
  const [fileCount, setFileCount] = useState(0);
  const enterDepth = useRef(0);
  const dropHandlerRef = useRef(onDrop);

  useEffect(() => {
    dropHandlerRef.current = onDrop;
  }, [onDrop]);

  useEffect(() => {
    const onEnter = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      enterDepth.current += 1;
      setFileCount(draggedFileCount(event));
      setDragging(true);
    };
    const onOver = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = COPY_EFFECT;
    };
    const onLeave = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      enterDepth.current = Math.max(0, enterDepth.current - 1);
      if (enterDepth.current === 0) setDragging(false);
    };
    const onDrop = (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      enterDepth.current = 0;
      setDragging(false);
      const files = Array.from(event.dataTransfer?.files ?? []);
      dropHandlerRef.current(files);
    };

    window.addEventListener(ENTER_EVENT, onEnter);
    window.addEventListener(OVER_EVENT, onOver);
    window.addEventListener(LEAVE_EVENT, onLeave);
    window.addEventListener(DROP_EVENT, onDrop);
    return () => {
      window.removeEventListener(ENTER_EVENT, onEnter);
      window.removeEventListener(OVER_EVENT, onOver);
      window.removeEventListener(LEAVE_EVENT, onLeave);
      window.removeEventListener(DROP_EVENT, onDrop);
    };
  }, []);

  return { dragging, fileCount };
}
