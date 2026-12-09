import "./style.css";
import type { Catalog } from "./types.ts";
import { localDateKey } from "./logic/daily.ts";
import { chain } from "./modes/chain.ts";
import { classic } from "./modes/classic.ts";
import { cover } from "./modes/cover.ts";
import { mountHome } from "./modes/home.ts";
import type { Ctx, Mode } from "./modes/mode.ts";
import { hideTip } from "./ui/tip.ts";

const MODES: Mode[] = [classic, cover, chain];

function $<T extends HTMLElement>(id: string): T {
  const e = document.getElementById(id);
  if (!e) throw new Error(`falta #${id}`);
  return e as T;
}

const app = $<HTMLElement>("app");
const sub = $<HTMLParagraphElement>("sub");

async function loadCatalog(): Promise<Catalog> {
  const res = await fetch(new URL("catalog.json", document.baseURI));
  if (!res.ok) throw new Error(`no se pudo cargar el catálogo (${res.status})`);
  return (await res.json()) as Catalog;
}

/** Cada modo vive en su propio #hash; sin hash, la pantalla de inicio. */
function route(ctx: Ctx): void {
  hideTip();
  const mode = MODES.find((m) => `#${m.id}` === location.hash);
  const back = document.createElement("a");
  back.href = "#";
  back.textContent = "← modos";
  back.className = "back";
  if (mode) {
    sub.replaceChildren(back, ` · ${mode.name} · ${ctx.dateKey}`);
    document.title = `Musicdle · ${mode.name}`;
    mode.mount(app, ctx);
  } else {
    sub.textContent = `Adivina discos · ${ctx.dateKey}`;
    document.title = "Musicdle";
    mountHome(app, ctx, MODES);
  }
  window.scrollTo(0, 0);
}

loadCatalog().then(
  (catalog) => {
    $("sample-banner").hidden = !catalog.sample;
    const ctx: Ctx = {
      albums: catalog.albums,
      byId: new Map(catalog.albums.map((a) => [a.id, a])),
      dateKey: localDateKey(new Date()),
    };
    window.addEventListener("hashchange", () => route(ctx));
    route(ctx);
  },
  (err: unknown) => {
    app.textContent = err instanceof Error ? err.message : String(err);
  },
);
