// SPDX-License-Identifier: GPL-3.0-or-later
import { describe, expect, it } from 'vitest';
import { coverageBadge } from '#scripts/badges';

describe('coverage badge', () => {
  it('shows the value and never rounds up', () => {
    expect(coverageBadge('lines', { covered: 1999, total: 2000 })).toEqual({
      schemaVersion: 1,
      label: 'coverage: lines',
      message: '99.9 %',
      color: 'brightgreen',
    });
    expect(coverageBadge('branches', { covered: 989, total: 1000 }).color).toBe('green');
    expect(coverageBadge('lines', { covered: 1, total: 2 }).color).toBe('red');
    expect(() => coverageBadge('lines', { covered: 0, total: 0 })).toThrow('No coverage');
  });
});
