import { useEffect, useRef, useState } from 'react';
import closedMaster from '../assets/treasure/chest-attraction-v1/chest-master-closed.png';
import type { ChestAttractionPixi } from './chestAttractionPixi';
import './TreasureAttraction.css';

/** Server award delivery is intentionally not inferred from local progress. */
export function TreasureAttraction() {
  const host = useRef<HTMLSpanElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    let disposed = false;
    let scene: ChestAttractionPixi | undefined;
    void import('./chestAttractionPixi').then(({ ChestAttractionPixi }) => ChestAttractionPixi.create(element, {
      fitMode: 'closed-alpha',
      closedAlphaWidth: 158,
    })).then(created => {
      if (disposed) { created.destroy(); return; }
      scene = created;
      created.setPose('closed');
      setReady(true);
    }).catch(() => {
      // Closed master is a static fallback if WebGL initialization fails.
    });
    return () => { disposed = true; scene?.destroy(); };
  }, []);
  return <span ref={host} className="treasure-attraction" aria-hidden="true">
    {!ready && <img className="treasure-attraction__fallback" src={closedMaster} alt="" />}
  </span>;
}
