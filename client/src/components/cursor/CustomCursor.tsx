import { useReducedMotion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { useFinePointer } from '../../hooks/useMediaQuery';

/**
 * A subtle magic-wand trail for fine pointers. Small Google-colour star glints
 * appear along the pointer path and fade away without replacing the native cursor.
 */
export function CustomCursor() {
  const fine = useFinePointer();
  const reduce = useReducedMotion();
  const enabled = fine && !reduce;
  const layerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!enabled) return;
    const layer = layerRef.current;
    if (!layer) return;

    const glyphs = ['✦', '✧', '⋆', '·'];
    const colours = ['blue', 'red', 'yellow', 'green'];
    let lastSpawn = 0;
    let index = 0;

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const now = performance.now();
      if (now - lastSpawn < 32) return;
      lastSpawn = now;

      const sparkle = document.createElement('span');
      sparkle.className = `cursor__sparkle cursor__sparkle--${colours[index % colours.length]}`;
      sparkle.textContent = glyphs[index % glyphs.length];
      sparkle.style.left = `${event.clientX}px`;
      sparkle.style.top = `${event.clientY}px`;
      sparkle.style.setProperty('--sparkle-size', `${10 + (index % 4) * 4}px`);
      sparkle.style.setProperty(
        '--sparkle-drift',
        `${(index % 2 ? 1 : -1) * (8 + (index % 3) * 5)}px`,
      );
      layer.appendChild(sparkle);
      sparkle.addEventListener('animationend', () => sparkle.remove(), { once: true });
      index += 1;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      layer.replaceChildren();
    };
  }, [enabled]);

  if (!enabled) return null;
  return <div ref={layerRef} className="cursor" aria-hidden="true" />;
}
