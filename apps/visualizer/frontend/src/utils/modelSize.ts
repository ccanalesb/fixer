const KB = 1024
const MB = 1024 * KB
const GB = 1024 * MB

/** A model's size on disk as the card says it: `777 MB`, `3.2 GB`, `12 KB`. */
export function formatModelSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB'
  if (bytes >= GB) return `${(bytes / GB).toFixed(1)} GB`
  if (bytes >= MB) return `${Math.round(bytes / MB)} MB`
  return `${Math.max(1, Math.round(bytes / KB))} KB`
}
