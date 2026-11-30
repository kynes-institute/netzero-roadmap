import type { EmissionFactor } from '../src/core/index.ts';
import kr from '../data/countries/kr.json' with { type: 'json' };
import uk from '../data/countries/uk.json' with { type: 'json' };
import us from '../data/countries/us.json' with { type: 'json' };
import jp from '../data/countries/jp.json' with { type: 'json' };
import cn from '../data/countries/cn.json' with { type: 'json' };
import krFactors from '../data/factors.kr.json' with { type: 'json' };
import ukFactors from '../data/factors.uk.json' with { type: 'json' };
import usFactors from '../data/factors.us.json' with { type: 'json' };
import jpFactors from '../data/factors.jp.json' with { type: 'json' };
import cnFactors from '../data/factors.cn.json' with { type: 'json' };
import krPrograms from '../data/programs.kr.json' with { type: 'json' };

export interface CountryInput { factorId: string; unit: string; toFactor: number; ko: string[]; en: string[]; ja?: string[]; zh?: string[] }
export interface Profile { label: string; labelEn?: string; labelJa?: string; labelZh?: string; gwp?: string; factors: EmissionFactor[] }
export interface Program { id: string; name: string; nameEn?: string; org: string; orgEn?: string; support: string; supportEn?: string; url: string; checked: string; schedule?: string; scheduleEn?: string }
export interface Country {
  id: string; name: string; nameEn: string; nameJa?: string; nameZh?: string; currency: string; locale: string;
  money: { mult: number; ko: string; en: string; ja?: string; zh?: string };
  /** Chart money axis: values divided by `div`, label per language. */
  chartScale?: { div: number; ko: string; en: string; ja: string; zh: string };
  /** 'partial' when the pack's licence or coverage could not be fully verified; shown in the UI. */
  packStatus?: 'complete' | 'partial'; packNote?: Record<string, string>;
  defaultProfile: string; profiles: Record<string, Profile>; dataset: string; datasetId: string; datasetVersion: string;
  inputs: CountryInput[]; helper: string[]; programs: Program[];
}

export const COUNTRIES: Record<string, Country> = {
  KR: { ...(kr as any), profiles: krFactors.profiles as any, dataset: `korea-ghg-factors v${krFactors.version}`, datasetId: krFactors.dataset, datasetVersion: krFactors.version, programs: krPrograms as Program[] },
  UK: { ...(uk as any), profiles: ukFactors.profiles as any, dataset: `UK DESNZ ${ukFactors.version}`, datasetId: ukFactors.dataset, datasetVersion: ukFactors.version, programs: [] },
  US: { ...(us as any), profiles: usFactors.profiles as any, dataset: `US EPA GHG Emission Factors Hub ${usFactors.version}`, datasetId: usFactors.dataset, datasetVersion: usFactors.version, programs: [] },
  JP: { ...(jp as any), profiles: jpFactors.profiles as any, dataset: `Japan MOE/METI reporting scheme ${jpFactors.version}`, datasetId: jpFactors.dataset, datasetVersion: jpFactors.version, programs: [] },
  CN: { ...(cn as any), profiles: cnFactors.profiles as any, dataset: `China MEE ${cnFactors.version}`, datasetId: cnFactors.dataset, datasetVersion: cnFactors.version, programs: [] },
};
export const countryList = () => Object.values(COUNTRIES);
