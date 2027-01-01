/**
 * What can be NULL. The catalog says only whether a function runs for a NULL argument (`proisstrict`), and not whether it
 * gives NULL for other arguments, so people write these lists. `tests/postgres/types-null.test.ts` calls each function and
 * each operator with sample values in Postgres. A function that no list has can always give NULL.
 *
 * The lists leave out two cases: `extract`, `date_part` and `to_char` give NULL for some fields of `infinity`, and `to_char`
 * and `to_number` for an empty format.
 */

function wordsOf(text: string): ReadonlySet<string> {
	return new Set(text.trim().split(/\s+/));
}

/** The functions of `pg_catalog` that give a value when no argument is NULL. */
export const totalFunctions = wordsOf(`
	abs acos acosd acosh age array_append array_cat array_fill array_positions array_prepend array_remove array_replace
	array_reverse array_sample array_shuffle array_sort array_to_json array_to_string ascii asin asind asinh atan atan2 atan2d atand
	atanh bit_count bit_length btrim cardinality casefold cbrt ceil ceiling char_length character_length chr clock_timestamp
	concat_ws convert convert_from convert_to cos cosd cosh cot cotd crc32 crc32c date date_add date_bin date_part date_subtract
	date_trunc daterange decode degrees div encode erf erfc exp extract factorial family floor format gamma gcd gen_random_uuid
	generate_series get_bit get_byte host hostmask inet_merge inet_same_family initcap int4range int8range isempty isfinite
	jsonb_array_elements jsonb_array_length jsonb_each jsonb_object jsonb_object_keys jsonb_pretty jsonb_strip_nulls json_array_elements
	json_array_length json_each json_object json_object_keys json_strip_nulls justify_days justify_hours justify_interval lcm left
	length lgamma like_escape ln log log10 lower_inc lower_inf lpad ltrim macaddr8_set7bit make_date make_interval
	make_time make_timestamp make_timestamptz masklen md5 mod netmask network normalize now numnode numrange
	octet_length overlaps overlay parse_ident phraseto_tsquery pi plainto_tsquery position power quote_ident quote_literal
	radians random random_normal range_merge regexp_count regexp_instr regexp_like regexp_replace regexp_split_to_array
	regexp_split_to_table repeat replace reverse right round row_to_json rpad rtrim set_bit set_byte set_masklen setweight
	sha224 sha256 sha384 sha512 sign sin sind sinh split_part sqrt starts_with statement_timestamp string_to_array
	strip strpos substr tan tand tanh text timeofday timezone to_ascii to_bin to_char to_date to_hex
	to_json to_jsonb to_number to_oct to_timestamp to_tsquery to_tsvector transaction_timestamp translate trim_array trim_scale
	trunc ts_delete ts_headline ts_rank ts_rank_cd tsrange tstzrange tsvector_to_array unistr upper_inc upper_inf uuidv4 uuidv7
	websearch_to_tsquery width_bucket
`);

/**
 * The forms of other functions that give a value when no argument is NULL. Their other forms can give NULL, such as `lower`
 * of an empty range and `substring` with a pattern.
 */
export const totalForms: ReadonlySet<string> = new Set([
	'current_setting text',
	'lower text',
	'substring bit int4',
	'substring bit int4 int4',
	'substring bytea int4',
	'substring bytea int4 int4',
	'substring text int4',
	'substring text int4 int4',
	'upper text',
]);

/** The functions of `pg_catalog` that give a value also for NULL arguments. */
export const neverNullFunctions = wordsOf(`
	concat count cume_dist current_database dense_rank json_build_array json_build_object jsonb_build_array
	jsonb_build_object ntile num_nonnulls num_nulls percent_rank pg_typeof quote_nullable rank row_number version
`);

/** The aggregates that give a value for a group with a row, when no argument is NULL. */
export const totalAggregates = wordsOf(`
	array_agg avg bit_and bit_or bit_xor bool_and bool_or every json_agg json_object_agg jsonb_agg jsonb_object_agg max min
	range_agg string_agg sum
`);

/** The aggregates that give a value for a group with a row, also when its arguments are NULL. */
export const collectingAggregates = wordsOf('array_agg json_agg jsonb_agg');

/** The operators of `pg_catalog` that can give NULL when no operand is NULL. */
export const partialOperators = wordsOf('-> ->> #> #>> # ## @? @@');

/** The forms of the other operators that can give NULL when no operand is NULL, as `operator left right`. */
export const partialForms: ReadonlySet<string> = new Set(['+ path path', '<-> path path']);

/** The comparisons that are never true for a NULL operand. */
export const strictComparisons = wordsOf('= <> < > <= >= ~~ !~~ ~~* !~~* ~ !~ ~* !~* @> <@ && ?');

/** The operators that give NULL for a NULL operand, so their result proves that the operands are not NULL. */
export const strictArithmetic = wordsOf('+ - * / % ^');
