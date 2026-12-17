import { defineGrammar } from '../../../generator/rules.ts';
import { clickhouseGrammar } from './clickhouse.ts';

/** The grammar of the ClickHouse dialect. */
export const grammar = defineGrammar({ base: clickhouseGrammar });
