import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  PALETTE,
  FORBIDDEN_OFF_PALETTE_FAMILIES
} from '../src/design-system/tokens/palette.js';

function collectSourceFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) {
      collectSourceFiles(full, out);
    } else if (/\.(jsx?|css)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

describe('Site-wide 5-family Color Palette enforcement', () => {
  it('defines all 5 semantic palette families and fixed domain channels', () => {
    expect(PALETTE.brand[600]).toBe('#e60000');
    expect(PALETTE.neutral[900]).toBe('#0f172a');
    expect(PALETTE.semantic.success[600]).toBe('#059669');
    expect(PALETTE.semantic.warning[600]).toBe('#d97706');
    expect(PALETTE.semantic.info[600]).toBe('#2563eb');
    expect(Object.values(PALETTE.carriers)).toEqual(['rose', 'emerald', 'amber', 'blue']);
  });

  it('has zero off-palette Tailwind utility color classes anywhere in src/', () => {
    const srcRoot = path.resolve(process.cwd(), 'src');
    const files = collectSourceFiles(srcRoot);
    const forbiddenRe = new RegExp(
      `\\b(${FORBIDDEN_OFF_PALETTE_FAMILIES.join('|')})-(0|50|100|200|300|400|500|600|700|800|900|950)\\b`,
      'g'
    );

    const violations = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      const matches = content.match(forbiddenRe);
      if (matches) {
        violations.push({
          file: path.relative(process.cwd(), file),
          classes: Array.from(new Set(matches))
        });
      }
    }

    expect(violations).toEqual([]);
  });
});
