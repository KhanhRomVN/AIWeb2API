/**
 * ------------------------------------------------------------------
 * Port Guide
 * ------------------------------------------------------------------
 * Hiển thị tutorialBox hướng dẫn tìm và kill process (PID) đang chiếm port
 * cho từng hệ điều hành khi phát hiện trùng port.
 *
 * Main functions:
 * - printPortInUseGuide() : In hộp hướng dẫn kill process theo OS
 * ------------------------------------------------------------------
 */

// ─── ANSI helpers ───────────────────────────────────────────────────────
const USE_COLOR = Boolean(process.stdout.isTTY) && !process.env['NO_COLOR'];

const ansi =
  (code: string) =>
  (t: string): string =>
    USE_COLOR ? `\x1b[${code}m${t}\x1b[0m` : t;

const bold = ansi('1');
const dim = ansi('2');
const yellow = ansi('1;33');
const red = ansi('1;31');
const cyan = ansi('1;36');
const green = ansi('1;32');

// eslint-disable-next-line no-control-regex
const ANSI_RE = /\x1b\[[0-9;]*m/g;
const vlen = (s: string): number => s.replace(ANSI_RE, '').length;

// ─── Types ──────────────────────────────────────────────────────────────
interface OsGuide {
  id: NodeJS.Platform | 'linux' | 'darwin' | 'win32';
  label: string;
  steps: { note: string; cmd: string }[];
}

// ─── Functions ──────────────────────────────────────────────────────────

const buildGuides = (port: number): OsGuide[] => [
  {
    id: 'linux',
    label: 'Linux',
    steps: [
      { note: 'Tìm PID', cmd: `lsof -i :${port}   (hoặc: ss -ltnp | grep :${port})` },
      { note: 'Kill nhanh', cmd: `kill -9 $(lsof -t -i:${port})` },
      { note: 'Hoặc', cmd: `fuser -k ${port}/tcp` },
    ],
  },
  {
    id: 'darwin',
    label: 'macOS',
    steps: [
      { note: 'Tìm PID', cmd: `lsof -i :${port}` },
      { note: 'Kill nhanh', cmd: `kill -9 $(lsof -t -i:${port})` },
    ],
  },
  {
    id: 'win32',
    label: 'Windows',
    steps: [
      { note: 'Tìm PID', cmd: `netstat -ano | findstr :${port}` },
      { note: 'Kill PID', cmd: 'taskkill /PID <PID> /F' },
      { note: 'PowerShell', cmd: `Stop-Process -Id (Get-NetTCPConnection -LocalPort ${port}).OwningProcess -Force` },
    ],
  },
];

export function printPortInUseGuide(port: number): void {
  const current = process.platform;
  const guides = buildGuides(port).sort((a, b) =>
    a.id === current ? -1 : b.id === current ? 1 : 0,
  );

  const rows: string[] = [
    `${red('✖')} ${bold(`Port ${port} đang bị process khác chiếm`)}`,
    dim('Hãy kill process đó rồi chạy lại, hoặc chọn port khác.'),
    '',
  ];

  for (const g of guides) {
    const tag = g.id === current ? `  ${green('◄ máy của bạn')}` : '';
    rows.push(`${yellow('◆')} ${bold(g.label)}${tag}`);
    for (const s of g.steps) {
      rows.push(`  ${dim(s.note.padEnd(10))} ${cyan(s.cmd)}`);
    }
    rows.push('');
  }
  rows.pop();

  const inner = Math.max(...rows.map(vlen)) + 2;
  const line = (s: string): string => `${yellow('│')} ${s}${' '.repeat(inner - vlen(s) - 1)}${yellow('│')}`;

  console.log();
  console.log('  ' + yellow(`╭${'─'.repeat(inner)}╮`));
  rows.forEach((r) => console.log('  ' + line(r)));
  console.log('  ' + yellow(`╰${'─'.repeat(inner)}╯`));
  console.log();
}