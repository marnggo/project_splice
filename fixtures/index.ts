import { ReplayFixtureSchema, type ReplayFixture } from '@/lib/run/types';
import type { ToolFixtures } from '@/lib/tools';
import gtmLaunch from './runs/gtm-launch.json';
import mealKit from './runs/meal-kit.json';
import rfcAudit from './runs/rfc-audit.json';
import readPage from './tools/read_page.json';
import webSearch from './tools/web_search.json';

// Parsed at import so a malformed fixture fails loudly in dev instead of mid-demo.
const runs = [mealKit, rfcAudit, gtmLaunch].map((f) => ReplayFixtureSchema.parse(f));

export const REPLAY_FIXTURES: Record<string, ReplayFixture> = Object.fromEntries(runs.map((f) => [f.id, f]));
export const REPLAY_ORDER = runs.map((f) => ({ id: f.id, goal: f.goal }));
export const DEFAULT_FIXTURE_ID = runs[0].id;

export const TOOL_FIXTURES: { web_search: ToolFixtures; read_page: ToolFixtures } = {
  web_search: webSearch,
  read_page: readPage,
};
