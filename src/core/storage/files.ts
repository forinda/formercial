// The storage contract a workspace needs: the handful of methods it calls, named
// here rather than borrowed whole from a driver.
//
// `@forinda/kickjs-storage` satisfies this as it stands — its disk driver pulls
// nothing in at runtime and guards against a key escaping the root through a
// symbolic link — so nothing here replaces it. Naming the contract is what lets
// the headless renderer supply its own: a project folder, read and written with
// `node:fs` and no framework behind it.
//
// Deliberately smaller than a driver's full surface. `getStream`, `url` and the
// multipart and signing calls belong to whoever serves files over HTTP, not to a
// workspace, and the app injects the driver separately for that.

/** What a file's bytes can be given as. */
export type FileBody = Uint8Array | string

export type FileStat = {
  size: number
  /** Buckets and memory keep this; disk does not. */
  contentType?: string
}

export type FileListOptions = {
  prefix?: string
  /** `'/'` groups keys by folder into `prefixes` instead of listing them. */
  delimiter?: string
  cursor?: string
  limit?: number
}

export type FileListPage = {
  keys?: string[]
  /** Folder names, when `delimiter` asked for them. Each ends in the delimiter. */
  prefixes?: string[]
  /** Pass back for the next page. Absent on the last one. */
  cursor?: string
}

/**
 * Keys are `<slug>/<path>`. An implementation must refuse one that escapes its
 * root, and must treat a missing key as `null` rather than an error.
 */
export interface Files {
  put(key: string, body: FileBody, options?: { contentType?: string }): Promise<void>
  /** `true` only if nothing was stored under `key`. Must be atomic: one winner. */
  putIfAbsent(key: string, body: FileBody, options?: { contentType?: string }): Promise<boolean>
  get(key: string): Promise<Uint8Array | null>
  stat(key: string): Promise<FileStat | null>
  /** A key that isn't there is not an error. */
  delete(key: string): Promise<void>
  list(options?: FileListOptions): Promise<FileListPage>
}
