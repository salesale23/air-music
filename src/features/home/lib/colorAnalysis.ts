export interface ColorBucket {
  count: number;
  sSum: number;
  hSum: number;
}

// Palette limits and fallbacks used when a region has no usable samples.
const LOGO_COLOR = "rgb(235, 242, 250)";
const DARK_CEILING = 30;
const BRIGHT_FLOOR = 180;
const FALLBACK_DARK = [18, 20, 24];
const FALLBACK_BRIGHT = [190, 200, 215];
const BASE_WEIGHT = 0.3;
const SATURATION_WEIGHT = 0.7;
const NEIGHBOUR_DISTANCE = 2;

export function createColorBuckets(count = 12): ColorBucket[] {
  return Array.from({ length: count }, () => ({
    count: 0,
    sSum: 0,
    hSum: 0,
  }));
}

// Bins must stay at least this many steps away from the excluded bin.
function isNeighbourBin(
  index: number,
  excludeBin: number,
  length: number,
): boolean {
  const diff = Math.abs(index - excludeBin);
  return Math.min(diff, length - diff) < NEIGHBOUR_DISTANCE;
}

function bucketScore(bucket: ColorBucket): number {
  const averageSaturation = bucket.sSum / bucket.count;
  return bucket.count * (BASE_WEIGHT + averageSaturation * SATURATION_WEIGHT);
}

function bucketThreshold(
  buckets: ColorBucket[],
  excludeBin: number,
  minCountRatio: number,
): number {
  if (!(excludeBin >= 0 && minCountRatio > 0)) return 0;
  const excludedCount = buckets[excludeBin]?.count ?? 0;
  return excludedCount * minCountRatio;
}

export function findBestBucket(
  buckets: ColorBucket[],
  excludeBin = -1,
  minCountRatio = 0,
): number {
  let bestBin = -1;
  let bestScore = -1;
  const threshold = bucketThreshold(buckets, excludeBin, minCountRatio);

  for (let index = 0; index < buckets.length; index++) {
    if (index === excludeBin) continue;
    const bucket = buckets[index];
    if (!bucket || bucket.count === 0 || bucket.count < threshold) continue;
    if (excludeBin >= 0 && isNeighbourBin(index, excludeBin, buckets.length)) {
      continue;
    }
    const score = bucketScore(bucket);
    if (score > bestScore) {
      bestScore = score;
      bestBin = index;
    }
  }

  return bestBin;
}

function shadeSum(
  sums: number[],
  count: number,
  fallback: number[],
  limit: (value: number) => number,
): number[] {
  if (!(count > 0)) return fallback;
  return sums.map((value) => limit(Math.round(value / count)));
}

export function getMonochromePalette(
  darkSum: number[],
  darkCount: number,
  brightSum: number[],
  brightCount: number,
) {
  const dark = shadeSum(darkSum, darkCount, FALLBACK_DARK, (value) =>
    Math.min(value, DARK_CEILING),
  );
  const bright = shadeSum(brightSum, brightCount, FALLBACK_BRIGHT, (value) =>
    Math.max(value, BRIGHT_FLOOR),
  );
  return {
    color1: `rgb(${dark[0]}, ${dark[1]}, ${dark[2]})`,
    color2: `rgb(${bright[0]}, ${bright[1]}, ${bright[2]})`,
    logoColor: LOGO_COLOR,
  };
}
