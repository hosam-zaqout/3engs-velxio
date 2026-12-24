/**
 * 3ENG.s — save / open projects from the page that embeds the simulator
 * (https://www.3engs.com/cad/esp32/). The page owns the account and the
 * storage; this side only packs the workspace and restores it.
 *
 *   page -> app  3engs:project-export {rid}        -> 3engs:project {rid, data, dirty}
 *   page -> app  3engs:project-load   {rid, data, dirty?} -> 3engs:project-loaded {rid, ok, error}
 *   page -> app  3engs:project-saved               (the exported state is now stored)
 *   app  -> page 3engs:app-ready                   (the editor is mounted)
 *   app  -> page 3engs:save                        (Save / Ctrl+S inside the editor)
 *   app  -> page 3engs:project-detached            (another project/example/import replaced it)
 */
import type { BoardInstance } from '../types/board';
import { useProjectStore } from '../store/useProjectStore';
import { useSimulatorStore } from '../store/useSimulatorStore';
import { buildVlxPayload, parseVlxFile } from '../utils/vlxFile';
import { computeProjectStateHash } from '../utils/projectPayload';
import { installSaveActionImpl } from './proSaveAction';

const ALLOWED = [
  'https://www.3engs.com',
  'https://3engs.com',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
];

let installed = false;
let opening = false;
let parentOrigin: string | null = null;
let baseline: string | null = null;
let baselineTimer: ReturnType<typeof setTimeout> | undefined;

function tell(msg: Record<string, unknown>): void {
  for (const origin of parentOrigin ? [parentOrigin] : ALLOWED) {
    try {
      window.parent.postMessage(msg, origin);
    } catch {
      /* not this origin */
    }
  }
}

/** Loading settles over a few frames (wires re-route, parts re-seat). */
function markCleanSoon(): void {
  clearTimeout(baselineTimer);
  baselineTimer = setTimeout(() => {
    baseline = computeProjectStateHash();
  }, 1500);
}

export function packProject(): string {
  const payload = buildVlxPayload();
  const live = useSimulatorStore.getState().boards;
  // .vlx leaves these two out; the saved project must not lose them.
  const boards = payload.boards.map((b) => {
    const src = live.find((x) => x.id === b.id);
    return {
      ...b,
      ...(src?.boardOptions ? { boardOptions: src.boardOptions } : {}),
      ...(src?.spiffsFiles ? { spiffsFiles: src.spiffsFiles } : {}),
    };
  });
  // A display's framebuffer is runtime state, not part of the project.
  const components = payload.components.map((c) => {
    if (!c.properties || !('imageData' in c.properties)) return c;
    const properties = { ...c.properties };
    delete properties.imageData;
    return { ...c, properties };
  });
  return JSON.stringify({ ...payload, boards, components });
}

export async function openProject(data: string): Promise<void> {
  const payload = await parseVlxFile(new File([data], 'project.vlx'));
  opening = true;
  useProjectStore.getState().clearCurrentProject();
  opening = false;
  useSimulatorStore.getState().loadProjectState({
    boards: payload.boards as unknown as BoardInstance[],
    fileGroups: payload.fileGroups,
    folderGroups: payload.folderGroups,
    components: payload.components,
    wires: payload.wires,
    activeBoardId: payload.activeBoardId,
  });
}

async function onMessage(ev: MessageEvent): Promise<void> {
  if (ev.source !== window.parent || !ALLOWED.includes(ev.origin)) return;
  const d = ev.data;
  if (!d || typeof d !== 'object' || typeof d.type !== 'string') return;
  parentOrigin = ev.origin;
  if (d.type === '3engs:project-export') {
    try {
      const dirty = baseline !== null && computeProjectStateHash() !== baseline;
      tell({ type: '3engs:project', rid: d.rid, data: packProject(), dirty });
    } catch (e) {
      tell({ type: '3engs:project', rid: d.rid, error: String((e as Error).message) });
    }
  } else if (d.type === '3engs:project-saved') {
    clearTimeout(baselineTimer);
    baseline = computeProjectStateHash();
  } else if (d.type === '3engs:project-load' && typeof d.data === 'string') {
    try {
      await openProject(d.data);
      if (d.dirty) {
        // unsaved work carried over a reload (language switch) stays unsaved
        clearTimeout(baselineTimer);
        baseline = '';
      } else {
        markCleanSoon();
      }
      tell({ type: '3engs:project-loaded', rid: d.rid, ok: true });
    } catch (e) {
      tell({
        type: '3engs:project-loaded',
        rid: d.rid,
        ok: false,
        error: String((e as Error).message),
      });
    }
  }
}

/** Called when the editor mounts. No-op outside the 3ENG.s page. */
export function installThreeengsProjects(): void {
  if (window.parent === window) return;
  if (!installed) {
    installed = true;
    window.addEventListener('message', (ev) => void onMessage(ev));
    installSaveActionImpl(() => tell({ type: '3engs:save' }));
    // Every path that swaps the workspace (example, import, new project) calls
    // this first. The page must forget the open project then, or the next Save
    // would overwrite it with unrelated content.
    const clear = useProjectStore.getState().clearCurrentProject;
    useProjectStore.setState({
      clearCurrentProject: () => {
        clear();
        if (!opening) tell({ type: '3engs:project-detached' });
      },
    });
  }
  markCleanSoon();
  tell({ type: '3engs:app-ready' });
}
