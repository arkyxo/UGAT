import { useEffect, useState } from "react";

export function useLoadStage(active) {
  const [stage, setStage] = useState(0);
  const [secs, setSecs] = useState(0);

  useEffect(() => {
    setStage(0);
    setSecs(0);
    if (!active) return;
    const tick = setInterval(() => setSecs((s) => s + 1), 1000);
    const t1 = setTimeout(() => setStage(1), 1000);
    const t2 = setTimeout(() => setStage(2), 10000);
    return () => { clearInterval(tick); clearTimeout(t1); clearTimeout(t2); };
  }, [active]);

  return { stage, secs };
}
