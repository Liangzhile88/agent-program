export interface TimelineEvent {
  readonly id: string;
  readonly occurredAt: string;
  readonly title: string;
  readonly description: string;
  readonly sourceIds: readonly string[];
  readonly confidence: number;
}

export function sortTimeline(
  events: readonly TimelineEvent[],
): TimelineEvent[] {
  return [...events].sort((left, right) =>
    left.occurredAt.localeCompare(right.occurredAt),
  );
}
