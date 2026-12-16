export interface RuntimeDateInfo {
  readonly date: string;
  readonly timeZone: string;
  readonly utcOffset: string;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function resolvedTimeZone(): string {
  try {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return timeZone.length > 0 ? timeZone : "local";
  } catch {
    return "local";
  }
}

export function resolveRuntimeDate(
  now: Date | null = new Date(),
): RuntimeDateInfo | null {
  if (now === null || Number.isNaN(now.getTime())) {
    return null;
  }

  const year = String(now.getFullYear()).padStart(4, "0");
  const month = pad2(now.getMonth() + 1);
  const day = pad2(now.getDate());
  const offsetMinutes = -now.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? "+" : "-";
  const absoluteMinutes = Math.abs(offsetMinutes);
  const utcOffset = `UTC${sign}${pad2(Math.floor(absoluteMinutes / 60))}:${pad2(absoluteMinutes % 60)}`;

  return {
    date: `${year}-${month}-${day}`,
    timeZone: resolvedTimeZone(),
    utcOffset,
  };
}

export function buildRuntimeDatePrompt(
  now: Date | null = new Date(),
): string {
  const info = resolveRuntimeDate(now);

  if (info === null) {
    return `运行时日期信息：
- 运行时当前日期不可用，无法判断题干中的日期相对现在是过去、今天还是未来。
- 不知道当前日期时，不得把实时搜索接口、网页当前页面或结构化接口返回的当前值当作带截止日期的历史值或截止日精确值。
- 必须优先寻找带明确日期的页面、快照、存档或历史版本证据；只能取得实时当前值时，必须明确标注为“当前值”，并说明无法与题目截止日期对齐。`;
  }

  return `运行时日期信息：
- 本次运行的当前日期是 ${info.date}（${info.timeZone}，${info.utcOffset}）。这是运行时系统日期，每次运行会自动更新；资料中出现的其他日期不改变这个当前日期。
- 遇到“截至/截止到某日”“最新/当前”“最早/最晚”等时间口径时，先把题干日期与当前日期（${info.date}）比较，明确它是过去、今天还是未来，再决定需要什么时间的证据。
- 实时搜索接口、网页当前页面或结构化接口返回的值是运行时当前值；当题目带早于当前日期的截止日期时，该当前值不等于截止日期的历史值。优先寻找带日期标记、页面快照、存档或历史版本中与截止日期对齐的证据。
- 如果只能取得实时当前值而没有截止日证据，必须标注为“当前值”，不得把它写成截止日的精确值或冒充历史值。
- 题目截止日期晚于当前日期时，不要用当前值冒充该未来日期的值；说明当前只能确认到哪个时点。`;
}
