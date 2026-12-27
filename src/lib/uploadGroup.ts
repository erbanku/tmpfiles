const WINDOW_MS = 3 * 60 * 1000;

export type UploadGroup<T> = { items: T[]; lastFileAt: number | null };

export function addResult<T>(
  previous: UploadGroup<T>,
  item: T,
  startedAt: number,
  completedAt: number,
  fileUpload: boolean,
  sameSelection: boolean,
): UploadGroup<T> {
  const gap = previous.lastFileAt === null ? Infinity : startedAt - previous.lastFileAt;
  const append = fileUpload && (sameSelection || (gap >= 0 && gap <= WINDOW_MS));
  return {
    items: append ? [...previous.items, item] : [item],
    lastFileAt: fileUpload ? completedAt : null,
  };
}

export function oldestFirst<T extends { lastModified: number }>(files: readonly T[]) {
  return [...files].sort((a, b) => a.lastModified - b.lastModified);
}
