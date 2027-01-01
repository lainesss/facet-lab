/**
 * The value range of a line inside a time window, including where it enters
 * and leaves the window. Points are ordered by time.
 */
export function visibleExtent(
  points: [number, number | null][],
  from: number,
  to: number,
): [number, number] | null {
  let min = Infinity;
  let max = -Infinity;
  const take = (value: number): void => {
    min = Math.min(min, value);
    max = Math.max(max, value);
  };
  let [lastTime, lastValue]: [number, number | null] = [NaN, null];
  for (const [time, value] of points) {
    if (value !== null) {
      if (time >= from && time <= to) take(value);
      if (lastValue !== null)
        for (const edge of [from, to])
          if (lastTime < edge && time > edge)
            take(
              lastValue +
                ((value - lastValue) * (edge - lastTime)) / (time - lastTime),
            );
    }
    [lastTime, lastValue] = [time, value];
  }
  return min <= max ? [min, max] : null;
}
