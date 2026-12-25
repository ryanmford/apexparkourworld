/**
 * Memory-bounded LRU cache enforcing both maximum entry count and maximum byte budget.
 * Evicts least-recently-used items first and refuses to store single entries exceeding `maxBytes`.
 */
export class ByteBoundedLru<V> {
  private readonly map = new Map<string, { value: V; bytes: number }>();
  private totalBytes = 0;
  private hitCount = 0;
  private missCount = 0;
  private readonly maxEntries: number;
  private readonly maxBytes: number;

  constructor(maxEntries: number, maxBytes: number) {
    this.maxEntries = maxEntries;
    this.maxBytes = maxBytes;
  }

  get size(): number {
    return this.map.size;
  }

  get bytes(): number {
    return this.totalBytes;
  }

  get hits(): number {
    return this.hitCount;
  }

  get misses(): number {
    return this.missCount;
  }

  get(key: string): V | undefined {
    const entry = this.map.get(key);
    if (!entry) {
      this.missCount += 1;
      return undefined;
    }
    this.hitCount += 1;
    this.map.delete(key);
    this.map.set(key, entry);
    return entry.value;
  }

  set(key: string, value: V, byteSize: number): boolean {
    const safeBytes = Math.max(0, Math.floor(byteSize));
    if (safeBytes > this.maxBytes || this.maxEntries <= 0) {
      return false;
    }

    const existing = this.map.get(key);
    if (existing) {
      this.totalBytes = Math.max(0, this.totalBytes - existing.bytes);
      this.map.delete(key);
    }

    while (
      this.map.size > 0 &&
      (this.map.size >= this.maxEntries || this.totalBytes + safeBytes > this.maxBytes)
    ) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey === undefined) break;
      const evicted = this.map.get(oldestKey);
      if (evicted) {
        this.totalBytes = Math.max(0, this.totalBytes - evicted.bytes);
      }
      this.map.delete(oldestKey);
    }

    this.map.set(key, { value, bytes: safeBytes });
    this.totalBytes += safeBytes;
    return true;
  }

  delete(key: string): boolean {
    const existing = this.map.get(key);
    if (!existing) return false;
    this.totalBytes = Math.max(0, this.totalBytes - existing.bytes);
    return this.map.delete(key);
  }

  clear(): void {
    this.map.clear();
    this.totalBytes = 0;
    this.hitCount = 0;
    this.missCount = 0;
  }
}
