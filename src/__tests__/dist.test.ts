import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Needs `npm run build` first; the release workflow builds before it tests.
describe.skipIf(!existsSync('dist'))('built package', () => {
  it('has only literal require() calls, the only kind Metro can resolve', () => {
    const files = (readdirSync('dist', { recursive: true }) as string[]).filter((f) => /\.m?js$/.test(f));
    const code = files.map((f) => readFileSync(`dist/${f}`, 'utf8')).join('\n');
    expect(code).not.toMatch(/\b__require\(/);
    expect(code).toMatch(/\brequire\("react-native"\)/);
  });
});
