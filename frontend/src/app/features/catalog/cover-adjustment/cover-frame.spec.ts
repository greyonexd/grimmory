import {describe, expect, it} from 'vitest';
import {adjustFrame, frameGeometry, INITIAL_FRAME} from './cover-frame';

describe('cover framing', () => {
  it('starts with the whole cover and does not pan at the original scale', () => {
    const frame = adjustFrame(400, 600, INITIAL_FRAME, 1, 0, {x: 0, y: 0}, {x: 80, y: 90});
    expect(frame.offset.x).toBeCloseTo(0);
    expect(frame.offset.y).toBeCloseTo(0);
    expect(frameGeometry(400, 600, frame).scale).toBe(1);
  });

  it('keeps every corner inside landscape, square and portrait images, even after an extreme drag', () => {
    for (const [width, height] of [[400, 600], [600, 400], [500, 500]]) {
      for (const angle of [-15, -3.5, 0, 3.5, 15]) {
        for (const zoom of [1, 1.18, 2.5]) {
          for (const delta of [-10000, 10000]) {
            const frame = adjustFrame(width, height, INITIAL_FRAME, zoom, angle, {x: 0, y: 0}, {x: delta, y: -delta});
            const {sin, cos, scale} = frameGeometry(width, height, frame);
            for (const x of [-width / 2, width / 2]) {
              for (const y of [-height / 2, height / 2]) {
                expect(Math.abs((x * cos + y * sin - frame.offset.x) / scale)).toBeLessThanOrEqual(width / 2 + 1e-8);
                expect(Math.abs((-x * sin + y * cos - frame.offset.y) / scale)).toBeLessThanOrEqual(height / 2 + 1e-8);
              }
            }
          }
        }
      }
    }
  });

  it('zooms around the fingers and follows the movement of their midpoint', () => {
    const point = {x: 40, y: -30};
    const moved = {x: 50, y: -20};
    const frame = adjustFrame(400, 600, INITIAL_FRAME, 2, 0, point, moved);
    expect(point.x * 2 + frame.offset.x).toBeCloseTo(moved.x);
    expect(point.y * 2 + frame.offset.y).toBeCloseTo(moved.y);
  });
});
