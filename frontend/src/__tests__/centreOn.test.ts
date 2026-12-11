/** Centring the map on an item picked from a panel's list. */
import { describe, it, expect } from 'vitest';
import { centredPan } from '../canvas/canvasUtils';
import { useViewStore } from '../store/viewStore';

describe('centring the map on a point', () => {
  it('puts the point at the canvas centre, at the current zoom', () => {
    const pan = centredPan(300, 200, 2, 800, 600);
    expect(pan).toEqual({ x: -200, y: -100 });
    // screen = map * zoom + pan
    expect([300 * 2 + pan.x, 200 * 2 + pan.y]).toEqual([400, 300]);
  });

  it('a panel asks through the view store; asking again for the same point is a new request', () => {
    const v = () => useViewStore.getState();
    v().requestCentre({ x: 5, y: 6 });
    const first = v().centreRequest;
    expect(first).toEqual({ x: 5, y: 6 });
    v().requestCentre({ x: 5, y: 6 });
    expect(v().centreRequest).not.toBe(first); // the canvas re-centres even if you panned away
    v().requestCentre(null);
    expect(v().centreRequest).toBeNull();
  });
});
