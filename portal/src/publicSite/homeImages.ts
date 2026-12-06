import { createContext, useEffect, useState } from 'react';

export const HomeImagesReady = createContext(true);

export function useHomeImagesReady(deferImages: boolean) {
  const [ready, setReady] = useState(!deferImages);

  useEffect(() => {
    if (!deferImages) return;
    let observer: PerformanceObserver | undefined;
    let frame = 0;
    const afterLoad = () => {
      if (performance.getEntriesByName('first-contentful-paint').length) {
        setReady(true);
      } else if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('paint')) {
        observer = new PerformanceObserver(list => {
          if (list.getEntriesByName('first-contentful-paint').length) {
            observer?.disconnect();
            setReady(true);
          }
        });
        observer.observe({ type: 'paint', buffered: true });
      } else {
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => setReady(true));
        });
      }
    };

    if (document.readyState === 'complete') afterLoad();
    else window.addEventListener('load', afterLoad, { once: true });

    return () => {
      window.removeEventListener('load', afterLoad);
      observer?.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [deferImages]);

  return ready;
}
