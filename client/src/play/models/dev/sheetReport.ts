/** What a contact sheet page tells `tools/models/capture.mjs` through `window.__sheet`. Development tools only. */
export interface CellReport {
  label: string
  triangles: number
  size: [number, number, number]
  minY: number
  opened: number
}

export interface SheetReport {
  ready: true
  key: string
  resolvedKey: string
  known: boolean
  page: number
  pages: number
  width: number
  height: number
  deltaRange: [number, number]
  cells: CellReport[]
  /** Free lines printed under the sheet by the capture tool. */
  notes?: string[]
  error?: string
}

declare global {
  interface Window {
    __sheet?: SheetReport
  }
}
