const RESET = "\u001b[0m";

function ansi(code: string, value: string, enabled: boolean): string {
  return enabled ? `\u001b[${code}m${value}${RESET}` : value;
}

export interface AppTheme {
  readonly enabled: boolean;
  readonly prompt: (value: string) => string;
  readonly accent: (value: string) => string;
  readonly info: (value: string) => string;
  readonly muted: (value: string) => string;
  readonly reasoning: (value: string) => string;
  readonly warning: (value: string) => string;
  readonly danger: (value: string) => string;
  readonly success: (value: string) => string;
  readonly bold: (value: string) => string;
}

export function createTheme(enabled: boolean): AppTheme {
  return {
    enabled,
    prompt: (value) => ansi("38;5;79", value, enabled),
    accent: (value) => ansi("38;5;79", value, enabled),
    info: (value) => ansi("38;5;75", value, enabled),
    muted: (value) => ansi("38;5;244", value, enabled),
    reasoning: (value) => ansi("38;5;141", value, enabled),
    warning: (value) => ansi("38;5;220", value, enabled),
    danger: (value) => ansi("38;5;210", value, enabled),
    success: (value) => ansi("38;5;114", value, enabled),
    bold: (value) => ansi("1", value, enabled),
  };
}
