// Runs Vitest with every path using an upper-case drive letter.
// On Windows, shells such as VS Code's Git Bash report "c:\…". Vitest then loads its runner
// and the test files under two different spellings of the same path, and every suite fails
// with "Vitest failed to find the current suite".
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const upperDrive = (p) => p.replace(/^[a-z]:/, (d) => d.toUpperCase());
const cwd = upperDrive(fileURLToPath(new URL('..', import.meta.url)));
const bin = upperDrive(fileURLToPath(new URL('../node_modules/vitest/vitest.mjs', import.meta.url)));
const { status } = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], { cwd, stdio: 'inherit' });
process.exit(status ?? 1);
