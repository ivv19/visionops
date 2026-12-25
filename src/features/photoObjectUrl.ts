import { useEffect, useState } from 'react';

export function usePhotoUrl(value: Blob | undefined) {
  const [current, setCurrent] = useState<{ value: Blob; url: string }>();
  useEffect(() => {
    if (!value) return;
    const url = URL.createObjectURL(value);
    setCurrent({ value, url });
    return () => URL.revokeObjectURL(url);
  }, [value]);
  return current?.value === value ? current?.url : undefined;
}

export function photoFilename(file: File, blob: Blob, suffix: string) {
  const extension =
    blob.type === 'image/png'
      ? 'png'
      : blob.type === 'image/webp'
        ? 'webp'
        : 'jpg';
  return `${file.name.replace(/\.[^.]+$/, '') || '照片'}-${suffix}.${extension}`;
}
