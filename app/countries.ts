import type { EmissionFactor } from '../src/core/index.ts';
import kr from '../data/countries/kr.json' with { type: 'json' };
import uk from '../data/countries/uk.json' with { type: 'json' };
import us from '../data/countries/us.json' with { type: 'json' };
import krFactors from '../data/factors.kr.json' with { type: 'json' };
import ukFactors from '../data/factors.uk.json' with { type: 'json' };
import usFactors from '../data/factors.us.json' with { type: 'json' };
import krPrograms from '../data/programs.kr.json' with { type: 'json' };

export interface CountryInput { factorId: string; unit: string; toFactor: number; ko: string[]; en: string[] }
export interface Profile { label: string; labelEn?: string; gwp?: string; factors: EmissionFactor[] }
export interface Program { id: string; name: string; nameEn?: string; org: string; orgEn?: string; support: string; supportEn?: string; url: string; checked: string; schedule?: string; scheduleEn?: string }
export interface Country {
  id: string; name: string; nameEn: string; currency: string; locale: string;
  money: { mult: number; ko: string; en: string };
  defaultProfile: string; profiles: Record<string, Profile>; dataset: string; datasetId: string; datasetVersion: string;
  inputs: CountryInput[]; helper: string[]; programs: Program[];
}

export const COUNTRIES: Record<string, Country> = {
  KR: { ...(kr as any), profiles: krFactors.profiles as any, dataset: `korea-ghg-factors v${krFactors.version}`, datasetId: krFactors.dataset, datasetVersion: krFactors.version, programs: krPrograms as Program[] },
  UK: { ...(uk as any), profiles: ukFactors.profiles as any, dataset: `UK DESNZ ${ukFactors.version}`, datasetId: ukFactors.dataset, datasetVersion: ukFactors.version, programs: [] },
  US: { ...(us as any), profiles: usFactors.profiles as any, dataset: `US EPA GHG Emission Factors Hub ${usFactors.version}`, datasetId: usFactors.dataset, datasetVersion: usFactors.version, programs: [] },
};
export const countryList = () => Object.values(COUNTRIES);
