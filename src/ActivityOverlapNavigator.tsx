import { useLayoutEffect, useRef } from 'react';
import './activityOverlaps.css';

export default function ActivityOverlapNavigator({ index, count, onCycle, restoreFocus }: {
  index: number; count: number; onCycle: (direction: number) => void;
  restoreFocus: { current: 'previous' | 'next' | null };
}) {
  const previous = useRef<HTMLButtonElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (restoreFocus.current) {
      (restoreFocus.current === 'previous' ? previous : next).current?.focus({ preventScroll: true });
      restoreFocus.current = null;
    }
  });
  if (count < 2 || index < 0) return null;
  function cycle(direction: number) {
    restoreFocus.current = direction < 0 ? 'previous' : 'next';
    onCycle(direction);
  }
  return <nav className='activity-overlap-nav' aria-label='Activities at map click point'>
    <button ref={previous} type='button' aria-label='Previous activity at this point' onClick={() => cycle(-1)}>«</button>
    <span role='status' aria-live='polite' aria-atomic='true' aria-label={`${index + 1} of ${count} activities at click point`}>{index + 1} of {count}<span className='activity-overlap-context'> activities at click point</span></span>
    <button ref={next} type='button' aria-label='Next activity at this point' onClick={() => cycle(1)}>»</button>
  </nav>;
}
