import type { ChangeEvent, RefObject } from "react";

export interface ImageFileInputProps {
  inputRef: RefObject<HTMLInputElement | null>;
  onPick: (file: File | undefined) => void;
}

const IMAGE_TYPES = "image/png,image/jpeg,image/webp,image/gif";

/**
 * Hidden image picker behind the avatar and playlist-cover buttons. Clears
 * the field value after each pick so picking the same file again still fires
 * change.
 */
export function ImageFileInput({ inputRef, onPick }: ImageFileInputProps) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    onPick(event.target.files?.[0]);
    event.target.value = "";
  };

  return (
    <input
      ref={inputRef}
      type="file"
      accept={IMAGE_TYPES}
      hidden
      onChange={handleChange}
    />
  );
}

export default ImageFileInput;
