/// <reference types="vite/client" />
declare module '@fontsource-variable/schibsted-grotesk'
declare module '@fontsource-variable/spline-sans-mono'
declare module 'gifenc' {
  export function GIFEncoder(): { writeFrame(i: Uint8Array, w: number, h: number, o: Record<string, unknown>): void; finish(): void; bytes(): Uint8Array }
  export function quantize(d: Uint8Array | Uint8ClampedArray, n: number, o?: Record<string, unknown>): number[][]
  export function applyPalette(d: Uint8Array | Uint8ClampedArray, p: number[][], f?: string): Uint8Array
}
interface Scan { root: string | null; suggest?: string; lost?: boolean; files: { rel: string; at: number; text: string }[]; folders: string[]; more: boolean }
interface Opened { path: string; text: string; error?: string }
interface Window { desk: {
  open(): Promise<Opened | null>; openRecent(p: string): Promise<Opened | null>; openDropped(f: File): Promise<Opened | null>
  save(path: string | null, text: string, name: string): Promise<string | null>
  recents(): Promise<{ path: string; name: string; dir: string; text: string }[]>
  pick(name: string, ext: string): Promise<{ token: string; name: string } | null>; write(t: string, b: string | Uint8Array): Promise<void>
  pdf(t: string, html: string, size: { w: number; h: number }): Promise<void>; reveal(t: string): Promise<void>
  draft: { read(): Promise<string | null>; write(t: string): Promise<void>; clear(): Promise<void> }
  theme(dark: boolean): Promise<void>; closeNow(): Promise<void>; onOpen(f: (d: Opened) => void): void; onAskClose(f: () => void): void; ready(): Promise<boolean>
  agent: { ready(): Promise<void>; answer(id: number, r: string | null, e?: string): Promise<void>; alert(t: string, b: string): Promise<void>; setup(): Promise<{ command: string; script: string }>; onAsk(f: (m: { id: number; name: string; args: any; agent: string }) => void): void }
  lib: { scan(): Promise<Scan>; create(): Promise<string>; choose(): Promise<string | null>; open(rel: string): Promise<Opened>; put(folder: string, name: string, text: string): Promise<string>; folder(name: string): Promise<string>
    move(rel: string, folder: string, name?: string): Promise<{ from: string; to: string }>; trash(rel: string): Promise<string>; show(): Promise<void> }
  props: { read(): Promise<string | null>; write(t: string): Promise<void> }
} }
