/** Writes the file list and version into the worker template. Used by the build and by its tests. */
export const renderServiceWorker = (template: string, precache: readonly string[], version: string): string =>
  template
    .replace('__VERSION__', version)
    .replace('[/* __PRECACHE__ */]', JSON.stringify(precache));
