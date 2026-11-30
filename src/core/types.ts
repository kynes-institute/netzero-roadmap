/** A cited source for a parameter. Every default value in this project must carry one. */
export interface SourceRef {
  title: string;
  url: string;
  version?: string;
  accessed?: string;
}

export type Scope = 1 | 2;

/** Emission factor expressed per activity unit, already converted to tCO2e. */
export interface EmissionFactor {
  id: string;
  label: string;
  /** English label (optional). */
  labelEn?: string;
  /** Japanese and Simplified Chinese labels (optional; UI falls back to English). */
  labelJa?: string;
  labelZh?: string;
  /** Activity unit, e.g. "MWh", "thousand Nm3", "kL", "tCO2e". */
  unit: string;
  scope: Scope;
  tco2ePerUnit: number;
  source: SourceRef;
  /** "verified" = checked against the primary source; "unverified" = must not be used without review. */
  status: 'verified' | 'partial' | 'derived' | 'unverified';
  note?: string;
}

export interface ActivityInput {
  factorId: string;
  amount: number;
}

export interface EmissionLine {
  factorId: string;
  label: string;
  scope: Scope;
  amount: number;
  unit: string;
  tco2e: number;
  source: SourceRef;
  factorStatus: EmissionFactor['status'];
}

export interface EmissionResult {
  lines: EmissionLine[];
  scope1: number;
  scope2: number;
  total: number;
  /** Factor ids that were used but are not verified. */
  warnings: string[];
}

export interface TargetRule {
  id: string;
  label: string;
  targetYear: number;
  /** Required absolute reduction (%) by base year for `targetYear`. Missing years are not supported by the rule. */
  reductionPctByBaseYear: Record<string, number>;
  /**
   * Optional two-way table: reduction (%) by base year, then by target year (e.g. SBTi SME Checklist v4.1 Table 1).
   * When present, `computeTarget` can use any target year listed in the table.
   */
  reductionPctTable?: Record<string, Record<string, number>>;
  /** Base years whose percentage could not be confirmed against the primary source. */
  unconfirmedBaseYears?: string[];
  source: SourceRef;
  note?: string;
}

export interface TargetResult {
  ruleId: string;
  baseYear: number;
  targetYear: number;
  reductionPct: number;
  baseEmissions: number;
  targetEmissions: number;
  confirmed: boolean;
}

export interface Measure {
  id: string;
  name: string;
  startYear: number;
  /** Annual reduction once implemented, tCO2e/yr. */
  reductionT: number;
  /** Investment, in the currency of the project (e.g. KRW, GBP, USD). */
  capex: number;
  /** Annual cost saving in the same currency per year (0 if none). */
  annualSaving: number;
  /** "sourced" when values come from a cited reference, "user" when entered by the user. */
  origin: 'sourced' | 'user';
  source?: SourceRef;
  /** Emissions the measure reduces. Default "1-2". Scope 3 measures count only in the all-scope long-term view. */
  scope?: '1-2' | '3';
}

export interface PathwayPoint {
  year: number;
  targetPath: number;
  plannedPath: number;
}

export interface PathwayResult {
  points: PathwayPoint[];
  /** Reduction still needed in the target year after all measures (>= 0). */
  gapT: number;
  totalMeasureReductionT: number;
}

export interface CashflowPoint {
  year: number;
  investment: number;
  saving: number;
  net: number;
  cumulative: number;
}
