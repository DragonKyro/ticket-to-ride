import type { MapId, MapRulesConfig } from '../types';
import { USA_MAP } from './usa';
import { EUROPE_MAP } from './europe';
import { NORDIC_MAP } from './nordic';
import { SWITZERLAND_MAP } from './switzerland';
import { INDIA_MAP } from './india';
import { LEGENDARY_ASIA_MAP } from './legendaryAsia';
import { LONDON_MAP, NEW_YORK_MAP, PARIS_MAP } from './citySeries';

export const MAPS: Record<MapId, MapRulesConfig> = {
  usa: USA_MAP,
  europe: EUROPE_MAP,
  nordic: NORDIC_MAP,
  switzerland: SWITZERLAND_MAP,
  india: INDIA_MAP,
  'legendary-asia': LEGENDARY_ASIA_MAP,
  'new-york': NEW_YORK_MAP,
  london: LONDON_MAP,
  paris: PARIS_MAP,
};

export const MAP_LIST: MapRulesConfig[] = [
  USA_MAP,
  EUROPE_MAP,
  NORDIC_MAP,
  SWITZERLAND_MAP,
  INDIA_MAP,
  LEGENDARY_ASIA_MAP,
  NEW_YORK_MAP,
  LONDON_MAP,
  PARIS_MAP,
];

export function getMapConfig(mapId: MapId): MapRulesConfig {
  return MAPS[mapId] ?? USA_MAP;
}
