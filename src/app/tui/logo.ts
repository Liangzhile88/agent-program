const LOGO_ROWS: readonly string[] = [
  "....................5E825858....................",
  "..............58585E827C7C58585858..............",
  "..........58585858587C7C58583434838334..........",
  "........34585858585858348383AD83898A34EC........",
  "......5E585858585858835F5F5F8383835F34343A......",
  "....58587C585883ADADAD838383838383835F34343A....",
  "....58583483ADADADAD838383AD8383835F5F5F34EB....",
  "..58345F89ADAD8383838383AD8AEE5F5F5F83898334EB..",
  "..348989838383838383838389B5EAEB8A83ADAD835FEA..",
  "..83AD835F8383838383838383B5EDEC8AADADAD835FEA..",
  "8AAD835F83AD5F8383838383838AF78A89ADADAD835FEBEA",
  "83AD8383838AEBF08A8383ADADADADADADADAD835F5FEAEA",
  "348383835F8AE9EBF683ADADAD838383838383835F5FEAEA",
  "3483AD83838A5F3B5FADAD83835F5F838383835F5FECEAEB",
  "..83ADADADADB489ADAD83838383AD8383835F5FEDEBEA..",
  "..34ADADD8B4ADAD83835FAD838383835F83835F3434EB..",
  "..3483ADADADAD838383838383835F5F5F5F3434343434..",
  "....5F83AD8383835F5F83835F5F5F5F5F3434343434....",
  "....EB5F5F83835F5F83835F5F5F5F34343434343434....",
  "......EB345F5F5F5F83835F343434583434343434......",
  "........7C343434343434345858585834343434........",
  "..........34587C7C58585834585834343434..........",
  "..............7CA6B2B2B28282585858..............",
  "....................B2B8B2B2....................",
];

// 每行 24 个像素，两位十六进制表示 xterm-256 颜色，“..” 为透明。
const LOGO_WIDTH = 24;
const RESET = "\u001b[0m";

function pixel(row: string, x: number): number | null {
  const hex = row.slice(x * 2, x * 2 + 2);
  return hex === ".." ? null : Number.parseInt(hex, 16);
}

export function renderLogo(enabled: boolean): readonly string[] {
  if (!enabled) {
    return [];
  }

  const lines: string[] = [];
  for (let y = 0; y < LOGO_ROWS.length; y += 2) {
    const topRow = LOGO_ROWS[y] ?? "";
    const bottomRow = LOGO_ROWS[y + 1] ?? "";
    let line = "";

    for (let x = 0; x < LOGO_WIDTH; x += 1) {
      const top = pixel(topRow, x);
      const bottom = pixel(bottomRow, x);

      if (top === null && bottom === null) {
        line += " ";
      } else if (top !== null && bottom === null) {
        line += `\u001b[38;5;${top}m▀${RESET}`;
      } else if (top === null && bottom !== null) {
        line += `\u001b[38;5;${bottom}m▄${RESET}`;
      } else {
        line += `\u001b[38;5;${top}m\u001b[48;5;${bottom}m▀${RESET}`;
      }
    }

    lines.push(line);
  }

  return lines;
}