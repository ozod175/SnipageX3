import { useEffect, useState } from "react";
import type { UpdateState } from "../../shared/updates";

/** Estado de las actualizaciones automáticas: valor inicial + cambios que emite el proceso principal. */
export function useUpdateState(): UpdateState | null {
  const [state, setState] = useState<UpdateState | null>(null);
  useEffect(() => {
    let alive = true;
    void window.snipage.updates.state().then((value) => { if (alive) setState(value); }).catch(() => {});
    const stop = window.snipage.updates.onState((value) => { if (alive) setState(value); });
    return () => { alive = false; stop(); };
  }, []);
  return state;
}
