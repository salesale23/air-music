export type ModuleLayout = string[][];

export const MODULE_COLUMNS = 2;

function emptyColumns(columns: number): string[][] {
  return Array.from({ length: columns }, () => []);
}

function splitColumns(keys: string[], columns: number): string[][] {
  if (columns < 1) return [];
  const result = emptyColumns(columns);
  keys.forEach((key, index) => {
    result[index % columns].push(key);
  });
  return result;
}

export function defaultLayout(
  keys: string[],
  columns = MODULE_COLUMNS,
): ModuleLayout {
  return [...splitColumns(keys, columns), ...emptyColumns(columns)];
}

export function reconcileLayout(
  layout: ModuleLayout | undefined,
  keys: string[],
  columns = MODULE_COLUMNS,
): ModuleLayout {
  if (!layout) return defaultLayout(keys, columns);

  const known = new Set(keys);
  const placed = new Set<string>();
  const next = Array.from({ length: columns * 2 }, (_, columnIndex) => {
    const kept: string[] = [];
    for (const key of layout[columnIndex] ?? []) {
      if (!known.has(key) || placed.has(key)) continue;
      placed.add(key);
      kept.push(key);
    }
    return kept;
  });

  for (const key of keys) {
    if (placed.has(key)) continue;
    let shortest = 0;
    for (let column = 1; column < columns; column++) {
      if (next[column].length < next[shortest].length) shortest = column;
    }
    next[shortest].push(key);
  }
  return next;
}

export function balanceColumns(
  layout: ModuleLayout,
  columns = MODULE_COLUMNS,
): ModuleLayout {
  const filled = layout.slice(0, columns).filter((column) => column.length > 0);
  if (filled.length !== 1) return layout;
  const [keys] = filled;
  if (keys.length < 2) return layout;
  return [...splitColumns(keys, columns), ...layout.slice(columns)];
}

export function visibleColumns(layout: ModuleLayout): ModuleLayout {
  return layout.slice(0, MODULE_COLUMNS);
}

export function hiddenColumns(layout: ModuleLayout): ModuleLayout {
  return layout.slice(MODULE_COLUMNS);
}

export function isHidden(layout: ModuleLayout, key: string): boolean {
  return hiddenColumns(layout).some((column) => column.includes(key));
}

export function sameLayout(a: ModuleLayout, b: ModuleLayout): boolean {
  if (a.length !== b.length) return false;
  return a.every((column, index) => {
    const other = b[index];
    if (column.length !== other.length) return false;
    return column.every((key, row) => key === other[row]);
  });
}

function locate(layout: ModuleLayout, key: string): [number, number] | null {
  for (let column = 0; column < layout.length; column++) {
    const row = layout[column].indexOf(key);
    if (row >= 0) return [column, row];
  }
  return null;
}

export function swapModules(
  layout: ModuleLayout,
  a: string,
  b: string,
): ModuleLayout {
  const first = locate(layout, a);
  const second = locate(layout, b);
  if (!first || !second || a === b) return layout;
  return layout.map((column, columnIndex) =>
    column.map((key, row) => {
      if (columnIndex === first[0] && row === first[1]) return b;
      if (columnIndex === second[0] && row === second[1]) return a;
      return key;
    }),
  );
}

export function moveToColumnEnd(
  layout: ModuleLayout,
  key: string,
  column: number,
): ModuleLayout {
  const from = locate(layout, key);
  if (!from || column >= layout.length) return layout;
  const alreadyAtEnd =
    from[0] === column && from[1] === layout[column].length - 1;
  if (alreadyAtEnd) return layout;

  return layout.map((keys, columnIndex) => {
    const remaining = keys.filter((entry) => entry !== key);
    if (columnIndex === column) remaining.push(key);
    return remaining;
  });
}

export function insertBefore(
  layout: ModuleLayout,
  key: string,
  target: string,
): ModuleLayout {
  if (key === target || !locate(layout, key)) return layout;
  const next = layout.map((keys) => keys.filter((entry) => entry !== key));
  const slot = locate(next, target);
  if (!slot) return layout;
  next[slot[0]].splice(slot[1], 0, key);
  return next;
}
