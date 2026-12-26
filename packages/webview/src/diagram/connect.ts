/** 線を引く操作を終えた所にある、ノードの ID */
export function nodeUnder(event: MouseEvent | TouchEvent): string | null {
  const point = 'changedTouches' in event ? event.changedTouches[0] : event;
  const under =
    point && document.elementFromPoint(point.clientX, point.clientY)?.closest('.react-flow__node');
  return (under instanceof HTMLElement && under.dataset.id) || null;
}
