type NamedPhoto = { file: File; identifier?: string };
export type PhotoIdentity = {
  duplicate: boolean;
  warning: string;
  label: string;
  number: number;
};

const key = (value = '') =>
  value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();

// Compare against the entire queue, including photos outside the current filter.
export function identifyPhotos<T extends NamedPhoto>(photos: T[]) {
  const identities = new Map<T, PhotoIdentity>();
  photos.forEach((item, index) => {
    const matching = photos.filter(
      (other) => other !== item && key(other.file.name) === key(item.file.name),
    );
    const duplicate = matching.length > 0;
    const label = item.identifier?.trim() ?? '';
    const warning = !duplicate
      ? ''
      : !label
        ? '同名未区分'
        : matching.some((other) => key(other.identifier) === key(label))
          ? '同名标识重复'
          : '';
    identities.set(item, {
      duplicate,
      warning,
      number: index + 1,
      label: [warning, label].filter(Boolean).join(' · '),
    });
  });
  return (item: T) => identities.get(item)!;
}
