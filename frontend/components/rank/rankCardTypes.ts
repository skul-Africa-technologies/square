/* eslint-disable @typescript-eslint/no-explicit-any */
export type REntry = {
  n: string;
  c: string;
  c2: string;
  t: number;
  ic: string;
  idea: string;
  fx: string[];
  tw?: string;
  shape?: string;
  gold?: boolean;
  q?: boolean;
  inf?: boolean;
  fw?: string[];
};

export interface RankCardContext {
  root: HTMLElement;
  stage: HTMLElement;
  card: HTMLElement;
  r: REntry;
  cur: number;
  timers: any[];
  parts: any[];
  rnd: (a: number, b: number) => number;
  at: (ms: number, f: () => void) => void;
  makeAdd: (c: HTMLElement, r: REntry, withVar?: boolean) => (cls: string, css: string, html?: string) => HTMLElement;
  burst: (n: number, o: any) => void;
  rise: (dur: number, rate: number) => void;
  firework: (x: number, y: number, cols: string[], n: number) => void;
  strike: () => void;
  kick: () => void;
}
