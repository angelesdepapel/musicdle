import type { Album } from "../types.ts";

export interface Ctx {
  albums: readonly Album[];
  byId: ReadonlyMap<string, Album>;
  /** "AAAA-MM-DD" local. */
  dateKey: string;
}

export type Progress = "nuevo" | "en curso" | "terminado";

export interface Mode {
  /** Va en la URL: #clasico, #caratula, #cadena. */
  id: string;
  name: string;
  description: string;
  progress(ctx: Ctx): Progress;
  mount(root: HTMLElement, ctx: Ctx): void;
}
