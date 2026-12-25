// SPDX-License-Identifier: GPL-3.0-or-later

export interface Coverage {
  covered: number;
  total: number;
}

export interface Badge {
  schemaVersion: 1;
  label: string;
  message: string;
  color: string;
}

/** A badge for shields.io. It cuts the value and never rounds up: 99.99 % is not 100 %. */
export function coverageBadge(kind: string, { covered, total }: Coverage): Badge {
  if (total <= 0) throw new Error(`No coverage for ${kind}`);
  const percent = Math.floor((covered * 1000) / total) / 10;
  return {
    schemaVersion: 1,
    label: `coverage: ${kind}`,
    message: `${percent} %`,
    color: percent >= 99 ? 'brightgreen' : percent >= 95 ? 'green' : 'red',
  };
}
