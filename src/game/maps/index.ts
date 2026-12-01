import type { MapId, MapRulesConfig } from '../types';
import { USA_MAP } from './usa';
import { EUROPE_MAP } from './europe';
import { NORDIC_MAP } from './nordic';
import { SWITZERLAND_MAP } from './switzerland';
import { INDIA_MAP } from './india';
import { LEGENDARY_ASIA_MAP } from './legendaryAsia';
import { TEAM_ASIA_MAP } from './teamAsia';
import { HEART_OF_AFRICA_MAP } from './africa';
import { NEDERLAND_MAP } from './nederland';
import { UNITED_KINGDOM_MAP } from './uk';
import { FRANCE_MAP } from './france';
import { OLD_WEST_MAP } from './oldWest';
import { POLAND_MAP } from './poland';
import { ITALY_MAP } from './italy';
import { JAPAN_MAP } from './japan';
import { IBERIA_MAP } from './iberia';
import { GERMANY_MAP } from './germany';
import { NORTHERN_LIGHTS_MAP } from './northernLights';
import { RAILS_AND_SAILS_GREAT_LAKES_MAP, RAILS_AND_SAILS_WORLD_MAP } from './railsAndSails';
import {
  AMSTERDAM_MAP,
  BERLIN_MAP,
  LONDON_MAP,
  NEW_YORK_MAP,
  PARIS_MAP,
  SAN_FRANCISCO_MAP,
} from './citySeries';

export const MAPS: Record<MapId, MapRulesConfig> = {
  usa: USA_MAP,
  europe: EUROPE_MAP,
  nordic: NORDIC_MAP,
  switzerland: SWITZERLAND_MAP,
  india: INDIA_MAP,
  'legendary-asia': LEGENDARY_ASIA_MAP,
  'team-asia': TEAM_ASIA_MAP,
  'heart-of-africa': HEART_OF_AFRICA_MAP,
  nederland: NEDERLAND_MAP,
  'united-kingdom': UNITED_KINGDOM_MAP,
  france: FRANCE_MAP,
  'old-west': OLD_WEST_MAP,
  poland: POLAND_MAP,
  italy: ITALY_MAP,
  japan: JAPAN_MAP,
  iberia: IBERIA_MAP,
  germany: GERMANY_MAP,
  'northern-lights': NORTHERN_LIGHTS_MAP,
  'rails-and-sails-world': RAILS_AND_SAILS_WORLD_MAP,
  'rails-and-sails-great-lakes': RAILS_AND_SAILS_GREAT_LAKES_MAP,
  'new-york': NEW_YORK_MAP,
  london: LONDON_MAP,
  amsterdam: AMSTERDAM_MAP,
  'san-francisco': SAN_FRANCISCO_MAP,
  berlin: BERLIN_MAP,
  paris: PARIS_MAP,
};

export const MAP_LIST: MapRulesConfig[] = [
  USA_MAP,
  EUROPE_MAP,
  NORDIC_MAP,
  SWITZERLAND_MAP,
  INDIA_MAP,
  LEGENDARY_ASIA_MAP,
  TEAM_ASIA_MAP,
  HEART_OF_AFRICA_MAP,
  NEDERLAND_MAP,
  UNITED_KINGDOM_MAP,
  FRANCE_MAP,
  OLD_WEST_MAP,
  POLAND_MAP,
  ITALY_MAP,
  JAPAN_MAP,
  IBERIA_MAP,
  GERMANY_MAP,
  NORTHERN_LIGHTS_MAP,
  RAILS_AND_SAILS_WORLD_MAP,
  RAILS_AND_SAILS_GREAT_LAKES_MAP,
  NEW_YORK_MAP,
  LONDON_MAP,
  AMSTERDAM_MAP,
  SAN_FRANCISCO_MAP,
  BERLIN_MAP,
  PARIS_MAP,
];

export function getMapConfig(mapId: MapId): MapRulesConfig {
  return MAPS[mapId] ?? USA_MAP;
}
