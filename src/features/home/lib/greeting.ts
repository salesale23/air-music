export type GreetingBucket = 'morning' | 'afternoon' | 'evening' | 'nocturnal';

export type GreetingTranslator = (key: string, vars?: Record<string, string | number>) => string;

const GREETING_BANDS: ReadonlyArray<{ until: number; bucket: GreetingBucket }> = [
  { until: 5, bucket: 'nocturnal' },
  { until: 12, bucket: 'morning' },
  { until: 17, bucket: 'afternoon' },
  { until: 22, bucket: 'evening' },
  { until: 24, bucket: 'nocturnal' },
];

export function greetingBucketForHour(hour: number): GreetingBucket {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  for (const band of GREETING_BANDS) {
    if (h < band.until) return band.bucket;
  }
  return 'nocturnal';
}

export function formatGreeting(
  name: string | null | undefined,
  date: Date,
  t: GreetingTranslator,
): string {
  const bucket = greetingBucketForHour(date.getHours());
  const trimmed = (name ?? '').trim();
  if (!trimmed) return t('welcome.' + bucket);
  return t('welcome.' + bucket + '_named', { name: trimmed });
}
