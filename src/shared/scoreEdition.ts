export interface ScoreEditionSummary {
  title: string;
  key: string;
  melody: boolean;
  repeat: boolean;
  review: boolean;
  search: string;
}

export interface ScoreChord { at: number; symbol: string }
export interface ScoreLink { toMeasure: number; toAt: number; lyricLine?: number; lines?: number[] }
export interface ScoreNote {
  at: number;
  duration: number;
  degree?: number;
  symbol?: string;
  octave?: number;
  dot?: boolean;
  key?: string;
  beams?: number;
  tuplet?: boolean;
  alter?: number;
  implicitAlter?: boolean;
  graceBefore?: { degree: number; octave?: number }[];
  fermata?: boolean;
  onlyLines?: number[];
  lyrics?: string[];
  alternateLink?: ScoreLink;
  link?: ScoreLink;
}
export interface ScoreStep {
  measure: number;
  lyricLine: number;
  fromAt?: number;
  untilAt?: number;
  key?: string;
  harmony?: ScoreChord[];
  octaveShift?: number;
}
export interface ScoreEditionPage {
  id: number;
  index: number;
  width: number;
  height: number;
  kind: string;
  displayTitle: string;
  key: string;
  meter: string;
  tempo: string;
  credits: string;
  footer: string;
  status: string;
  flags: string[];
  dirText: string[];
  unitIssues: number[];
  inferredBars: number[];
  lyrics: string[][];
  grid: [number, number, number, number[], ...unknown[]][];
  playOrder?: ScoreStep[];
  melody: {
    key?: string;
    meter?: string;
    events: ScoreNote[];
    harmony?: ScoreChord[];
    ending?: number | string;
    leftBarline?: string;
    rightBarline?: string;
  }[];
}
export interface ScoreEdition { pages: ScoreEditionPage[]; notes: string[] }
