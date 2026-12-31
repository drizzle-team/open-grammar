// This file is written by `bun run catalog:import` from dialects/postgres/upstream/REL_19_0/catalog. Do not edit it.

/** `name category preferred kind array element subscript`: the category, the kind and the element are those of pg_type. The last letter is `a` for a type that is an array and `s` for another type with subscripts. */
export const typeText = `_record P - p - record a
aclitem U - b a - -
any P - p - - -
anyarray P - p - - -
anycompatible P - p - - -
anycompatiblearray P - p - - -
anycompatiblemultirange P - p - - -
anycompatiblenonarray P - p - - -
anycompatiblerange P - p - - -
anyelement P - p - - -
anyenum P - p - - -
anymultirange P - p - - -
anynonarray P - p - - -
anyrange P - p - - -
bit V - b a - -
bool B p b a - -
box G - b a point s
bpchar S - b a - -
bytea U - b a - -
char Z - b a - -
cid U - b a - -
cidr I - b a - -
circle G - b a - -
cstring P - p a - -
date D - b a - -
datemultirange R - m a - -
daterange R - r a - -
event_trigger P - p - - -
fdw_handler P - p - - -
float4 N - b a - -
float8 N p b a - -
gtsvector U - b a - -
index_am_handler P - p - - -
inet I p b a - -
int2 N - b a - -
int2vector A - b a int2 a
int4 N - b a - -
int4multirange R - m a - -
int4range R - r a - -
int8 N - b a - -
int8multirange R - m a - -
int8range R - r a - -
internal P - p - - -
interval T p b a - -
json U - b a - -
jsonb U - b a - s
jsonpath U - b a - -
language_handler P - p - - -
line G - b a float8 s
lseg G - b a point s
macaddr U - b a - -
macaddr8 U - b a - -
money N - b a - -
name S - b a char s
numeric N - b a - -
nummultirange R - m a - -
numrange R - r a - -
oid N p b a - -
oid8 N - b a - -
oidvector A - b a oid a
path G - b a - -
pg_attribute C - c a - -
pg_brin_bloom_summary Z - b - - -
pg_brin_minmax_multi_summary Z - b - - -
pg_class C - c a - -
pg_ddl_command P - p - - -
pg_dependencies Z - b - - -
pg_lsn U - b a - -
pg_mcv_list Z - b - - -
pg_ndistinct Z - b - - -
pg_node_tree Z - b - - -
pg_proc C - c a - -
pg_snapshot U - b a - -
pg_type C - c a - -
point G - b a float8 s
polygon G - b a - -
record P - p - - -
refcursor U - b a - -
regclass N - b a - -
regcollation N - b a - -
regconfig N - b a - -
regdatabase N - b a - -
regdictionary N - b a - -
regnamespace N - b a - -
regoper N - b a - -
regoperator N - b a - -
regproc N - b a - -
regprocedure N - b a - -
regrole N - b a - -
regtype N - b a - -
table_am_handler P - p - - -
text S p b a - -
tid U - b a - -
time D - b a - -
timestamp D - b a - -
timestamptz D p b a - -
timetz D - b a - -
trigger P - p - - -
tsm_handler P - p - - -
tsmultirange R - m a - -
tsquery U - b a - -
tsrange R - r a - -
tstzmultirange R - m a - -
tstzrange R - r a - -
tsvector U - b a - -
txid_snapshot U - b a - -
unknown X - p - - -
uuid U - b a - -
varbit V p b a - -
varchar S - b a - -
void P - p - - -
xid U - b a - -
xid8 U - b a - -
xml U - b a - -`;

/** `range subtype multirange`. */
export const rangeText = `daterange date datemultirange
int4range int4 int4multirange
int8range int8 int8multirange
numrange numeric nummultirange
tsrange timestamp tsmultirange
tstzrange timestamptz tstzmultirange`;

/** `source target context method`, with the letters of pg_cast. */
export const castText = `bit bit i f
bit int4 e f
bit int8 e f
bit varbit i b
bool bpchar a f
bool int4 e f
bool text a f
bool varchar a f
box circle e f
box lseg e f
box point e f
box polygon a f
bpchar bpchar i f
bpchar char a f
bpchar name i f
bpchar text i f
bpchar varchar i f
bpchar xml e f
bytea int2 e f
bytea int4 e f
bytea int8 e f
bytea uuid e f
char bpchar a f
char int4 e f
char text i f
char varchar a f
cidr bpchar a f
cidr inet i b
cidr text a f
cidr varchar a f
circle box e f
circle point e f
circle polygon e f
date timestamp i f
date timestamptz i f
daterange datemultirange e f
float4 float8 i f
float4 int2 a f
float4 int4 a f
float4 int8 a f
float4 numeric a f
float8 float4 a f
float8 int2 a f
float8 int4 a f
float8 int8 a f
float8 numeric a f
inet bpchar a f
inet cidr a f
inet text a f
inet varchar a f
int2 bytea e f
int2 float4 i f
int2 float8 i f
int2 int4 i f
int2 int8 i f
int2 numeric i f
int2 oid i f
int2 oid8 i f
int2 regclass i f
int2 regcollation i f
int2 regconfig i f
int2 regdatabase i f
int2 regdictionary i f
int2 regnamespace i f
int2 regoper i f
int2 regoperator i f
int2 regproc i f
int2 regprocedure i f
int2 regrole i f
int2 regtype i f
int4 bit e f
int4 bool e f
int4 bytea e f
int4 char e f
int4 float4 i f
int4 float8 i f
int4 int2 a f
int4 int8 i f
int4 money a f
int4 numeric i f
int4 oid i b
int4 oid8 i f
int4 regclass i b
int4 regcollation i b
int4 regconfig i b
int4 regdatabase i b
int4 regdictionary i b
int4 regnamespace i b
int4 regoper i b
int4 regoperator i b
int4 regproc i b
int4 regprocedure i b
int4 regrole i b
int4 regtype i b
int4range int4multirange e f
int8 bit e f
int8 bytea e f
int8 float4 i f
int8 float8 i f
int8 int2 a f
int8 int4 a f
int8 money a f
int8 numeric i f
int8 oid i f
int8 oid8 i b
int8 regclass i f
int8 regcollation i f
int8 regconfig i f
int8 regdatabase i f
int8 regdictionary i f
int8 regnamespace i f
int8 regoper i f
int8 regoperator i f
int8 regproc i f
int8 regprocedure i f
int8 regrole i f
int8 regtype i f
int8range int8multirange e f
interval interval i f
interval time a f
json jsonb a i
jsonb bool e f
jsonb float4 e f
jsonb float8 e f
jsonb int2 e f
jsonb int4 e f
jsonb int8 e f
jsonb json a i
jsonb numeric e f
lseg point e f
macaddr macaddr8 i f
macaddr8 macaddr i f
money numeric a f
name bpchar a f
name text i f
name varchar a f
numeric float4 i f
numeric float8 i f
numeric int2 a f
numeric int4 a f
numeric int8 a f
numeric money a f
numeric numeric i f
numrange nummultirange e f
oid int4 a b
oid int8 a f
oid oid8 a f
oid regclass i b
oid regcollation i b
oid regconfig i b
oid regdatabase i b
oid regdictionary i b
oid regnamespace i b
oid regoper i b
oid regoperator i b
oid regproc i b
oid regprocedure i b
oid regrole i b
oid regtype i b
oid8 int8 a b
path polygon a f
pg_dependencies bytea i b
pg_dependencies text i i
pg_mcv_list bytea i b
pg_mcv_list text i i
pg_ndistinct bytea i b
pg_ndistinct text i i
pg_node_tree text i b
point box a f
polygon box e f
polygon circle e f
polygon path a f
polygon point e f
regclass int4 a b
regclass int8 a f
regclass oid i b
regcollation int4 a b
regcollation int8 a f
regcollation oid i b
regconfig int4 a b
regconfig int8 a f
regconfig oid i b
regdatabase int4 a b
regdatabase int8 a f
regdatabase oid i b
regdictionary int4 a b
regdictionary int8 a f
regdictionary oid i b
regnamespace int4 a b
regnamespace int8 a f
regnamespace oid i b
regoper int4 a b
regoper int8 a f
regoper oid i b
regoper regoperator i b
regoperator int4 a b
regoperator int8 a f
regoperator oid i b
regoperator regoper i b
regproc int4 a b
regproc int8 a f
regproc oid i b
regproc regprocedure i b
regprocedure int4 a b
regprocedure int8 a f
regprocedure oid i b
regprocedure regproc i b
regrole int4 a b
regrole int8 a f
regrole oid i b
regtype int4 a b
regtype int8 a f
regtype oid i b
text bpchar i b
text char a f
text name i f
text regclass i f
text varchar i b
text xml e f
time interval i f
time time i f
time timetz i f
timestamp date a f
timestamp time a f
timestamp timestamp i f
timestamp timestamptz i f
timestamptz date a f
timestamptz time a f
timestamptz timestamp a f
timestamptz timestamptz i f
timestamptz timetz a f
timetz time a f
timetz timetz i f
tsrange tsmultirange e f
tstzrange tstzmultirange e f
uuid bytea e f
varbit bit i b
varbit varbit i f
varchar bpchar i b
varchar char a f
varchar name i f
varchar regclass i f
varchar text i b
varchar varchar i f
varchar xml e f
xid8 xid e f
xml bpchar a b
xml text a b
xml varchar a b`;

/** `name TAB left right result;...`. The left type of a prefix operator is `-`. */
export const operatorText = `!!	- tsquery tsquery
!~	name text bool;text text bool;bpchar text bool
!~*	name text bool;text text bool;bpchar text bool
!~~	name text bool;text text bool;bpchar text bool;bytea bytea bool
!~~*	name text bool;text text bool;bpchar text bool
#	- path int4;box box box;- polygon int4;lseg lseg point;line line point;bit bit bit;int2 int2 int2;int4 int4 int4;int8 int8 int8
##	point line point;point lseg point;point box point;lseg box point;line lseg point;lseg lseg point
#-	jsonb _text jsonb
#>	json _text json;jsonb _text jsonb
#>>	json _text text;jsonb _text text
%	int8 int8 int8;int2 int2 int2;int4 int4 int4;numeric numeric numeric
&	macaddr macaddr macaddr;macaddr8 macaddr8 macaddr8;inet inet inet;bit bit bit;int2 int2 int2;int4 int4 int4;int8 int8 int8
&&	polygon polygon bool;box box bool;circle circle bool;inet inet bool;anyarray anyarray bool;tsquery tsquery tsquery;anyrange anyrange bool;anyrange anymultirange bool;anymultirange anyrange bool;anymultirange anymultirange bool
&<	polygon polygon bool;box box bool;circle circle bool;anyrange anyrange bool;anyrange anymultirange bool;anymultirange anyrange bool;anymultirange anymultirange bool
&<|	box box bool;polygon polygon bool;circle circle bool
&>	polygon polygon bool;box box bool;circle circle bool;anyrange anyrange bool;anyrange anymultirange bool;anymultirange anyrange bool;anymultirange anymultirange bool
*	int4 int4 int4;int2 int2 int2;int2 int4 int4;int4 int2 int4;float4 float4 float4;float8 float8 float8;int8 int8 int8;int8 int4 int8;int4 int8 int8;int8 int2 int8;int2 int8 int8;point point point;path point path;box point box;money float4 money;float4 money money;money float8 money;money int8 money;money int4 money;money int2 money;float8 money money;int8 money money;int4 money money;int2 money money;float4 float8 float8;float8 float4 float8;circle point circle;interval float8 interval;float8 interval interval;numeric numeric numeric;anyrange anyrange anyrange;anymultirange anymultirange anymultirange
*<	record record bool
*<=	record record bool
*<>	record record bool
*=	record record bool
*>	record record bool
*>=	record record bool
+	int2 int2 int2;int4 int4 int4;int2 int4 int4;int4 int2 int4;float4 float4 float4;float8 float8 float8;int8 int8 int8;int8 int4 int8;int4 int8 int8;int8 int2 int8;int2 int8 int8;point point point;path path path;path point path;box point box;money money money;_aclitem aclitem _aclitem;date interval timestamp;date int4 date;float4 float8 float8;float8 float4 float8;timestamptz interval timestamptz;interval interval interval;date time timestamp;date timetz timestamptz;time date timestamp;timetz date timestamptz;circle point circle;inet int8 inet;int8 inet inet;numeric numeric numeric;time interval time;timetz interval timetz;interval time time;- int8 int8;- int2 int2;- int4 int4;- float4 float4;- float8 float8;- numeric numeric;timestamp interval timestamp;interval date timestamp;interval timetz timetz;interval timestamp timestamp;interval timestamptz timestamptz;int4 date date;pg_lsn numeric pg_lsn;numeric pg_lsn pg_lsn;anyrange anyrange anyrange;anymultirange anymultirange anymultirange
-	- int8 int8;int2 int2 int2;int4 int4 int4;int2 int4 int4;int4 int2 int4;- int4 int4;- int2 int2;- float4 float4;- float8 float8;float4 float4 float4;float8 float8 float8;int8 int8 int8;int8 int4 int8;int4 int8 int8;int8 int2 int8;int2 int8 int8;point point point;path point path;box point box;money money money;_aclitem aclitem _aclitem;date interval timestamp;date date int4;date int4 date;float4 float8 float8;float8 float4 float8;timestamptz timestamptz interval;timestamptz interval timestamptz;- interval interval;interval interval interval;time time interval;circle point circle;inet int8 inet;inet inet int8;- numeric numeric;numeric numeric numeric;time interval time;timetz interval timetz;timestamp timestamp interval;timestamp interval timestamp;pg_lsn pg_lsn numeric;pg_lsn numeric pg_lsn;anyrange anyrange anyrange;jsonb text jsonb;jsonb _text jsonb;jsonb int4 jsonb;anymultirange anymultirange anymultirange
->	json text json;json int4 json;jsonb text jsonb;jsonb int4 jsonb
->>	json text text;json int4 text;jsonb text text;jsonb int4 text
-|-	anyrange anyrange bool;anyrange anymultirange bool;anymultirange anyrange bool;anymultirange anymultirange bool
/	int2 int2 int2;int4 int4 int4;int2 int4 int4;int4 int2 int4;float4 float4 float4;float8 float8 float8;int8 int8 int8;int8 int4 int8;int4 int8 int8;int8 int2 int8;int2 int8 int8;point point point;path point path;box point box;money float4 money;money float8 money;money int8 money;money int4 money;money int2 money;money money float8;float4 float8 float8;float8 float4 float8;circle point circle;interval float8 interval;numeric numeric numeric
<	int4 int8 bool;bool bool bool;int2 int2 bool;int4 int4 bool;name text bool;text name bool;xid8 xid8 bool;tid tid bool;int8 int8 bool;int8 int4 bool;box box bool;int2 int4 bool;int4 int2 bool;oid oid bool;oidvector oidvector bool;float4 float4 bool;char char bool;name name bool;text text bool;float8 float8 bool;path path bool;money money bool;bpchar bpchar bool;anyarray anyarray bool;date date bool;time time bool;timetz timetz bool;float4 float8 bool;float8 float4 bool;timestamptz timestamptz bool;interval interval bool;circle circle bool;lseg lseg bool;macaddr macaddr bool;macaddr8 macaddr8 bool;inet inet bool;numeric numeric bool;bit bit bool;varbit varbit bool;int2 int8 bool;int8 int2 bool;bytea bytea bool;timestamp timestamp bool;date timestamp bool;date timestamptz bool;timestamp date bool;timestamptz date bool;timestamp timestamptz bool;timestamptz timestamp bool;uuid uuid bool;pg_lsn pg_lsn bool;anyenum anyenum bool;tsvector tsvector bool;tsquery tsquery bool;record record bool;anyrange anyrange bool;jsonb jsonb bool;anymultirange anymultirange bool;oid8 oid8 bool
<->	point point float8;point line float8;line point float8;point lseg float8;lseg point float8;point box float8;box point float8;lseg line float8;line lseg float8;lseg box float8;box lseg float8;point path float8;path point float8;box box float8;path path float8;line line float8;lseg lseg float8;polygon polygon float8;circle circle float8;point circle float8;circle point float8;point polygon float8;polygon point float8;circle polygon float8;polygon circle float8;tsquery tsquery tsquery
<<	polygon polygon bool;box box bool;point point bool;circle circle bool;inet inet bool;bit int4 bit;int2 int4 int2;int4 int4 int4;int8 int4 int8;anyrange anyrange bool;anyrange anymultirange bool;anymultirange anyrange bool;anymultirange anymultirange bool
<<=	inet inet bool
<<|	circle circle bool;point point bool;box box bool;polygon polygon bool
<=	int4 int8 bool;bool bool bool;name text bool;text name bool;xid8 xid8 bool;tid tid bool;int8 int8 bool;int8 int4 bool;box box bool;int2 int2 bool;int4 int4 bool;int2 int4 bool;int4 int2 bool;oid oid bool;oidvector oidvector bool;float4 float4 bool;char char bool;name name bool;text text bool;float8 float8 bool;path path bool;money money bool;bpchar bpchar bool;anyarray anyarray bool;date date bool;time time bool;timetz timetz bool;float4 float8 bool;float8 float4 bool;timestamptz timestamptz bool;interval interval bool;circle circle bool;lseg lseg bool;macaddr macaddr bool;macaddr8 macaddr8 bool;inet inet bool;numeric numeric bool;bit bit bool;varbit varbit bool;int2 int8 bool;int8 int2 bool;bytea bytea bool;timestamp timestamp bool;date timestamp bool;date timestamptz bool;timestamp date bool;timestamptz date bool;timestamp timestamptz bool;timestamptz timestamp bool;uuid uuid bool;pg_lsn pg_lsn bool;anyenum anyenum bool;tsvector tsvector bool;tsquery tsquery bool;record record bool;anyrange anyrange bool;jsonb jsonb bool;anymultirange anymultirange bool;oid8 oid8 bool
<>	int4 int8 bool;bool bool bool;name text bool;text name bool;xid xid bool;xid int4 bool;xid8 xid8 bool;tid tid bool;int8 int8 bool;int8 int4 bool;int4 int4 bool;int2 int2 bool;text text bool;int2 int4 bool;int4 int2 bool;oid oid bool;oidvector oidvector bool;float4 float4 bool;char char bool;name name bool;float8 float8 bool;point point bool;money money bool;bpchar bpchar bool;anyarray anyarray bool;date date bool;time time bool;timetz timetz bool;float4 float8 bool;float8 float4 bool;timestamptz timestamptz bool;interval interval bool;circle circle bool;lseg lseg bool;macaddr macaddr bool;macaddr8 macaddr8 bool;inet inet bool;numeric numeric bool;bit bit bool;varbit varbit bool;int2 int8 bool;int8 int2 bool;bytea bytea bool;timestamp timestamp bool;date timestamp bool;date timestamptz bool;timestamp date bool;timestamptz date bool;timestamp timestamptz bool;timestamptz timestamp bool;uuid uuid bool;pg_lsn pg_lsn bool;anyenum anyenum bool;tsvector tsvector bool;tsquery tsquery bool;record record bool;anyrange anyrange bool;jsonb jsonb bool;anymultirange anymultirange bool;oid8 oid8 bool
<@	polygon polygon bool;box box bool;point box bool;point path bool;point polygon bool;point circle bool;circle circle bool;point line bool;point lseg bool;lseg line bool;lseg box bool;anyarray anyarray bool;tsquery tsquery bool;anyelement anyrange bool;anyrange anyrange bool;jsonb jsonb bool;anyelement anymultirange bool;anyrange anymultirange bool;anymultirange anymultirange bool;anymultirange anyrange bool
<^	point point bool;box box bool
=	int4 int8 bool;bool bool bool;char char bool;name name bool;int2 int2 bool;int4 int4 bool;text text bool;name text bool;text name bool;xid xid bool;xid int4 bool;xid8 xid8 bool;cid cid bool;tid tid bool;int8 int8 bool;int8 int4 bool;box box bool;int2 int4 bool;int4 int2 bool;oid oid bool;oidvector oidvector bool;float4 float4 bool;float8 float8 bool;path path bool;money money bool;aclitem aclitem bool;bpchar bpchar bool;anyarray anyarray bool;date date bool;time time bool;timetz timetz bool;float4 float8 bool;float8 float4 bool;timestamptz timestamptz bool;interval interval bool;circle circle bool;lseg lseg bool;line line bool;macaddr macaddr bool;macaddr8 macaddr8 bool;inet inet bool;numeric numeric bool;bit bit bool;varbit varbit bool;int2 int8 bool;int8 int2 bool;bytea bytea bool;timestamp timestamp bool;date timestamp bool;date timestamptz bool;timestamp date bool;timestamptz date bool;timestamp timestamptz bool;timestamptz timestamp bool;uuid uuid bool;pg_lsn pg_lsn bool;anyenum anyenum bool;tsvector tsvector bool;tsquery tsquery bool;record record bool;anyrange anyrange bool;jsonb jsonb bool;anymultirange anymultirange bool;oid8 oid8 bool
>	int4 int8 bool;bool bool bool;name text bool;text name bool;xid8 xid8 bool;tid tid bool;int8 int8 bool;int8 int4 bool;box box bool;int2 int2 bool;int4 int4 bool;int2 int4 bool;int4 int2 bool;oid oid bool;oidvector oidvector bool;float4 float4 bool;char char bool;name name bool;text text bool;float8 float8 bool;path path bool;money money bool;bpchar bpchar bool;anyarray anyarray bool;date date bool;time time bool;timetz timetz bool;float4 float8 bool;float8 float4 bool;timestamptz timestamptz bool;interval interval bool;circle circle bool;lseg lseg bool;macaddr macaddr bool;macaddr8 macaddr8 bool;inet inet bool;numeric numeric bool;bit bit bool;varbit varbit bool;int2 int8 bool;int8 int2 bool;bytea bytea bool;timestamp timestamp bool;date timestamp bool;date timestamptz bool;timestamp date bool;timestamptz date bool;timestamp timestamptz bool;timestamptz timestamp bool;uuid uuid bool;pg_lsn pg_lsn bool;anyenum anyenum bool;tsvector tsvector bool;tsquery tsquery bool;record record bool;anyrange anyrange bool;jsonb jsonb bool;anymultirange anymultirange bool;oid8 oid8 bool
>=	int4 int8 bool;bool bool bool;name text bool;text name bool;xid8 xid8 bool;tid tid bool;int8 int8 bool;int8 int4 bool;box box bool;int2 int2 bool;int4 int4 bool;int2 int4 bool;int4 int2 bool;oid oid bool;oidvector oidvector bool;float4 float4 bool;char char bool;name name bool;text text bool;float8 float8 bool;path path bool;money money bool;bpchar bpchar bool;anyarray anyarray bool;date date bool;time time bool;timetz timetz bool;float4 float8 bool;float8 float4 bool;timestamptz timestamptz bool;interval interval bool;circle circle bool;lseg lseg bool;macaddr macaddr bool;macaddr8 macaddr8 bool;inet inet bool;numeric numeric bool;bit bit bool;varbit varbit bool;int2 int8 bool;int8 int2 bool;bytea bytea bool;timestamp timestamp bool;date timestamp bool;date timestamptz bool;timestamp date bool;timestamptz date bool;timestamp timestamptz bool;timestamptz timestamp bool;uuid uuid bool;pg_lsn pg_lsn bool;anyenum anyenum bool;tsvector tsvector bool;tsquery tsquery bool;record record bool;anyrange anyrange bool;jsonb jsonb bool;anymultirange anymultirange bool;oid8 oid8 bool
>>	polygon polygon bool;box box bool;point point bool;circle circle bool;inet inet bool;bit int4 bit;int2 int4 int2;int4 int4 int4;int8 int4 int8;anyrange anyrange bool;anyrange anymultirange bool;anymultirange anyrange bool;anymultirange anymultirange bool
>>=	inet inet bool
>^	point point bool;box box bool
?	jsonb text bool
?#	path path bool;box box bool;lseg lseg bool;lseg line bool;lseg box bool;line box bool;line line bool
?&	jsonb _text bool
?-	point point bool;- lseg bool;- line bool
?-|	lseg lseg bool;line line bool
?|	point point bool;- lseg bool;- line bool;jsonb _text bool
?||	lseg lseg bool;line line bool
@	- int8 int8;- float4 float4;- float8 float8;- int2 int2;- int4 int4;- numeric numeric
@-@	- path float8;- lseg float8
@>	polygon polygon bool;box box bool;box point bool;path point bool;polygon point bool;circle point bool;_aclitem aclitem bool;circle circle bool;anyarray anyarray bool;tsquery tsquery bool;anyrange anyelement bool;anyrange anyrange bool;jsonb jsonb bool;anymultirange anyelement bool;anymultirange anyrange bool;anymultirange anymultirange bool;anyrange anymultirange bool
@?	jsonb jsonpath bool
@@	- box point;- lseg point;- polygon point;- circle point;tsvector tsquery bool;tsquery tsvector bool;text text bool;text tsquery bool;jsonb jsonpath bool
@@@	tsvector tsquery bool;tsquery tsvector bool
^	float8 float8 float8;numeric numeric numeric
^@	text text bool
|	macaddr macaddr macaddr;macaddr8 macaddr8 macaddr8;inet inet inet;bit bit bit;int2 int2 int2;int4 int4 int4;int8 int8 int8
|&>	box box bool;polygon polygon bool;circle circle bool
|/	- float8 float8
|>>	circle circle bool;point point bool;box box bool;polygon polygon bool
||	anycompatiblearray anycompatible anycompatiblearray;anycompatible anycompatiblearray anycompatiblearray;anycompatiblearray anycompatiblearray anycompatiblearray;text text text;varbit varbit varbit;bytea bytea bytea;text anynonarray text;anynonarray text text;tsvector tsvector tsvector;tsquery tsquery tsquery;jsonb jsonb jsonb
||/	- float8 float8
~	name text bool;text text bool;bpchar text bool;- macaddr macaddr;- macaddr8 macaddr8;- inet inet;- bit bit;- int2 int2;- int4 int4;- int8 int8
~*	name text bool;text text bool;bpchar text bool
~<=~	text text bool;bpchar bpchar bool
~<~	text text bool;bpchar bpchar bool
~=	polygon polygon bool;box box bool;point point bool;circle circle bool
~>=~	text text bool;bpchar bpchar bool
~>~	text text bool;bpchar bpchar bool
~~	name text bool;text text bool;bpchar text bool;bytea bytea bool
~~*	name text bool;text text bool;bpchar text bool`;

/** `name TAB letters defaults result arguments [names [columns]];...`. The letters are the kind, `s` for a set, `v` for variadic and `t` for strict. */
export const functionText = `abbrev	f--t 0 text inet;f--t 0 text cidr
abs	f--t 0 float4 float4;f--t 0 float8 float8;f--t 0 int8 int8;f--t 0 int4 int4;f--t 0 int2 int2;f--t 0 numeric numeric
aclcontains	f--t 0 bool _aclitem,aclitem
acldefault	f--t 0 _aclitem char,oid
aclexplode	fs-t 0 record _aclitem acl grantor:oid,grantee:oid,privilege_type:text,is_grantable:bool
aclinsert	f--t 0 _aclitem _aclitem,aclitem
aclitemeq	f--t 0 bool aclitem,aclitem
aclitemin	f--t 0 aclitem cstring
aclitemout	f--t 0 cstring aclitem
aclremove	f--t 0 _aclitem _aclitem,aclitem
acos	f--t 0 float8 float8
acosd	f--t 0 float8 float8
acosh	f--t 0 float8 float8
age	f--t 0 int4 xid;f--t 0 interval timestamptz,timestamptz;f--t 0 interval timestamptz;f--t 0 interval timestamp,timestamp;f--t 0 interval timestamp
amvalidate	f--t 0 bool oid
any_in	f--t 0 any cstring
any_out	f--t 0 cstring any
any_value	a--- 0 anyelement anyelement
any_value_transfn	f--t 0 anyelement anyelement,anyelement
anyarray_in	f--t 0 anyarray cstring
anyarray_out	f--t 0 cstring anyarray
anyarray_send	f--t 0 bytea anyarray
anycompatible_in	f--t 0 anycompatible cstring
anycompatible_out	f--t 0 cstring anycompatible
anycompatiblearray_in	f--t 0 anycompatiblearray cstring
anycompatiblearray_out	f--t 0 cstring anycompatiblearray
anycompatiblearray_send	f--t 0 bytea anycompatiblearray
anycompatiblemultirange_in	f--t 0 anycompatiblemultirange cstring,oid,int4
anycompatiblemultirange_out	f--t 0 cstring anycompatiblemultirange
anycompatiblenonarray_in	f--t 0 anycompatiblenonarray cstring
anycompatiblenonarray_out	f--t 0 cstring anycompatiblenonarray
anycompatiblerange_in	f--t 0 anycompatiblerange cstring,oid,int4
anycompatiblerange_out	f--t 0 cstring anycompatiblerange
anyelement_in	f--t 0 anyelement cstring
anyelement_out	f--t 0 cstring anyelement
anyenum_in	f--t 0 anyenum cstring
anyenum_out	f--t 0 cstring anyenum
anymultirange_in	f--t 0 anymultirange cstring,oid,int4
anymultirange_out	f--t 0 cstring anymultirange
anynonarray_in	f--t 0 anynonarray cstring
anynonarray_out	f--t 0 cstring anynonarray
anyrange_in	f--t 0 anyrange cstring,oid,int4
anyrange_out	f--t 0 cstring anyrange
anytextcat	f--t 0 text anynonarray,text
area	f--t 0 float8 box;f--t 0 float8 path;f--t 0 float8 circle
array_agg	a--- 0 anyarray anynonarray;a--- 0 anyarray anyarray
array_append	f--- 0 anycompatiblearray anycompatiblearray,anycompatible
array_cat	f--- 0 anycompatiblearray anycompatiblearray,anycompatiblearray
array_dims	f--t 0 text anyarray
array_eq	f--t 0 bool anyarray,anyarray
array_fill	f--- 0 anyarray anyelement,_int4;f--- 0 anyarray anyelement,_int4,_int4
array_ge	f--t 0 bool anyarray,anyarray
array_gt	f--t 0 bool anyarray,anyarray
array_in	f--t 0 anyarray cstring,oid,int4
array_larger	f--t 0 anyarray anyarray,anyarray
array_le	f--t 0 bool anyarray,anyarray
array_length	f--t 0 int4 anyarray,int4
array_lower	f--t 0 int4 anyarray,int4
array_lt	f--t 0 bool anyarray,anyarray
array_ndims	f--t 0 int4 anyarray
array_ne	f--t 0 bool anyarray,anyarray
array_out	f--t 0 cstring anyarray
array_position	f--- 0 int4 anycompatiblearray,anycompatible;f--- 0 int4 anycompatiblearray,anycompatible,int4
array_positions	f--- 0 _int4 anycompatiblearray,anycompatible
array_prepend	f--- 0 anycompatiblearray anycompatible,anycompatiblearray
array_remove	f--- 0 anycompatiblearray anycompatiblearray,anycompatible
array_replace	f--- 0 anycompatiblearray anycompatiblearray,anycompatible,anycompatible
array_reverse	f--t 0 anyarray anyarray
array_sample	f--t 0 anyarray anyarray,int4
array_send	f--t 0 bytea anyarray
array_shuffle	f--t 0 anyarray anyarray
array_smaller	f--t 0 anyarray anyarray,anyarray
array_sort	f--t 0 anyarray anyarray;f--t 0 anyarray anyarray,bool array,descending;f--t 0 anyarray anyarray,bool,bool array,descending,nulls_first
array_to_json	f--t 0 json anyarray;f--t 0 json anyarray,bool
array_to_string	f--t 0 text anyarray,text;f--- 0 text anyarray,text,text
array_to_tsvector	f--t 0 tsvector _text
array_upper	f--t 0 int4 anyarray,int4
arraycontained	f--t 0 bool anyarray,anyarray
arraycontains	f--t 0 bool anyarray,anyarray
arrayoverlap	f--t 0 bool anyarray,anyarray
ascii	f--t 0 int4 text
asin	f--t 0 float8 float8
asind	f--t 0 float8 float8
asinh	f--t 0 float8 float8
atan	f--t 0 float8 float8
atan2	f--t 0 float8 float8,float8
atan2d	f--t 0 float8 float8,float8
atand	f--t 0 float8 float8
atanh	f--t 0 float8 float8
avg	a--- 0 numeric int8;a--- 0 numeric int4;a--- 0 numeric int2;a--- 0 numeric numeric;a--- 0 float8 float4;a--- 0 float8 float8;a--- 0 interval interval
binary_upgrade_add_sub_rel_state	f--- 0 void text,oid,char,pg_lsn
binary_upgrade_check_logical_slot_pending_wal	f--t 0 pg_lsn name,pg_lsn
binary_upgrade_create_conflict_detection_slot	f--- 0 void -
binary_upgrade_create_empty_extension	f--- 0 void text,text,bool,text,_oid,_text,_text
binary_upgrade_replorigin_advance	f--- 0 void text,pg_lsn
binary_upgrade_set_missing_value	f--t 0 void oid,text,text
binary_upgrade_set_next_array_pg_type_oid	f--t 0 void oid
binary_upgrade_set_next_attribute_versions	f--t 0 void _pg_lsn
binary_upgrade_set_next_heap_pg_class_oid	f--t 0 void oid
binary_upgrade_set_next_heap_relfilenode	f--t 0 void oid
binary_upgrade_set_next_index_pg_class_oid	f--t 0 void oid
binary_upgrade_set_next_index_relfilenode	f--t 0 void oid
binary_upgrade_set_next_multirange_array_pg_type_oid	f--t 0 void oid
binary_upgrade_set_next_multirange_pg_type_oid	f--t 0 void oid
binary_upgrade_set_next_pg_authid_oid	f--t 0 void oid
binary_upgrade_set_next_pg_enum_oid	f--t 0 void oid
binary_upgrade_set_next_pg_tablespace_oid	f--t 0 void oid
binary_upgrade_set_next_pg_type_oid	f--t 0 void oid
binary_upgrade_set_next_toast_pg_class_oid	f--t 0 void oid
binary_upgrade_set_next_toast_relfilenode	f--t 0 void oid
binary_upgrade_set_record_init_privs	f--t 0 void bool
bit	f--t 0 bit int4,int4;f--t 0 bit bit,int4,bool;f--t 0 bit int8,int4
bit_and	a--- 0 int2 int2;a--- 0 int4 int4;a--- 0 int8 int8;a--- 0 bit bit
bit_count	f--t 0 int8 bytea;f--t 0 int8 bit
bit_in	f--t 0 bit cstring,oid,int4
bit_length	f--t 0 int4 bytea;f--t 0 int4 text;f--t 0 int4 bit
bit_or	a--- 0 int2 int2;a--- 0 int4 int4;a--- 0 int8 int8;a--- 0 bit bit
bit_out	f--t 0 cstring bit
bit_send	f--t 0 bytea bit
bit_xor	a--- 0 int2 int2;a--- 0 int4 int4;a--- 0 int8 int8;a--- 0 bit bit
bitand	f--t 0 bit bit,bit
bitcat	f--t 0 varbit varbit,varbit
bitcmp	f--t 0 int4 bit,bit
biteq	f--t 0 bool bit,bit
bitge	f--t 0 bool bit,bit
bitgt	f--t 0 bool bit,bit
bitle	f--t 0 bool bit,bit
bitlt	f--t 0 bool bit,bit
bitne	f--t 0 bool bit,bit
bitnot	f--t 0 bit bit
bitor	f--t 0 bit bit,bit
bitshiftleft	f--t 0 bit bit,int4
bitshiftright	f--t 0 bit bit,int4
bittypmodin	f--t 0 int4 _cstring
bittypmodout	f--t 0 cstring int4
bitxor	f--t 0 bit bit,bit
bool	f--t 0 bool jsonb;f--t 0 bool int4
bool_and	a--- 0 bool bool
bool_or	a--- 0 bool bool
booland_statefunc	f--t 0 bool bool,bool
booleq	f--t 0 bool bool,bool
boolge	f--t 0 bool bool,bool
boolgt	f--t 0 bool bool,bool
boolin	f--t 0 bool cstring
boolle	f--t 0 bool bool,bool
boollt	f--t 0 bool bool,bool
boolne	f--t 0 bool bool,bool
boolor_statefunc	f--t 0 bool bool,bool
boolout	f--t 0 cstring bool
boolsend	f--t 0 bytea bool
bound_box	f--t 0 box box,box
box	f--t 0 box point,point;f--t 0 box polygon;f--t 0 box point;f--t 0 box circle
box_above	f--t 0 bool box,box
box_above_eq	f--t 0 bool box,box
box_add	f--t 0 box box,point
box_below	f--t 0 bool box,box
box_below_eq	f--t 0 bool box,box
box_center	f--t 0 point box
box_contain	f--t 0 bool box,box
box_contain_pt	f--t 0 bool box,point
box_contained	f--t 0 bool box,box
box_distance	f--t 0 float8 box,box
box_div	f--t 0 box box,point
box_eq	f--t 0 bool box,box
box_ge	f--t 0 bool box,box
box_gt	f--t 0 bool box,box
box_in	f--t 0 box cstring
box_intersect	f--t 0 box box,box
box_le	f--t 0 bool box,box
box_left	f--t 0 bool box,box
box_lt	f--t 0 bool box,box
box_mul	f--t 0 box box,point
box_out	f--t 0 cstring box
box_overabove	f--t 0 bool box,box
box_overbelow	f--t 0 bool box,box
box_overlap	f--t 0 bool box,box
box_overleft	f--t 0 bool box,box
box_overright	f--t 0 bool box,box
box_right	f--t 0 bool box,box
box_same	f--t 0 bool box,box
box_send	f--t 0 bytea box
box_sub	f--t 0 box box,point
bpchar	f--t 0 bpchar name;f--t 0 bpchar bpchar,int4,bool;f--t 0 bpchar char
bpchar_larger	f--t 0 bpchar bpchar,bpchar
bpchar_pattern_ge	f--t 0 bool bpchar,bpchar
bpchar_pattern_gt	f--t 0 bool bpchar,bpchar
bpchar_pattern_le	f--t 0 bool bpchar,bpchar
bpchar_pattern_lt	f--t 0 bool bpchar,bpchar
bpchar_smaller	f--t 0 bpchar bpchar,bpchar
bpcharcmp	f--t 0 int4 bpchar,bpchar
bpchareq	f--t 0 bool bpchar,bpchar
bpcharge	f--t 0 bool bpchar,bpchar
bpchargt	f--t 0 bool bpchar,bpchar
bpchariclike	f--t 0 bool bpchar,text
bpcharicnlike	f--t 0 bool bpchar,text
bpcharicregexeq	f--t 0 bool bpchar,text
bpcharicregexne	f--t 0 bool bpchar,text
bpcharin	f--t 0 bpchar cstring,oid,int4
bpcharle	f--t 0 bool bpchar,bpchar
bpcharlike	f--t 0 bool bpchar,text
bpcharlt	f--t 0 bool bpchar,bpchar
bpcharne	f--t 0 bool bpchar,bpchar
bpcharnlike	f--t 0 bool bpchar,text
bpcharout	f--t 0 cstring bpchar
bpcharregexeq	f--t 0 bool bpchar,text
bpcharregexne	f--t 0 bool bpchar,text
bpcharsend	f--t 0 bytea bpchar
bpchartypmodin	f--t 0 int4 _cstring
bpchartypmodout	f--t 0 cstring int4
brin_bloom_summary_in	f--t 0 pg_brin_bloom_summary cstring
brin_bloom_summary_out	f--t 0 cstring pg_brin_bloom_summary
brin_bloom_summary_send	f--t 0 bytea pg_brin_bloom_summary
brin_desummarize_range	f--t 0 void regclass,int8
brin_minmax_multi_summary_in	f--t 0 pg_brin_minmax_multi_summary cstring
brin_minmax_multi_summary_out	f--t 0 cstring pg_brin_minmax_multi_summary
brin_minmax_multi_summary_send	f--t 0 bytea pg_brin_minmax_multi_summary
brin_summarize_new_values	f--t 0 int4 regclass
brin_summarize_range	f--t 0 int4 regclass,int8
broadcast	f--t 0 inet inet
btarraycmp	f--t 0 int4 anyarray,anyarray
btboolcmp	f--t 0 int4 bool,bool
btbpchar_pattern_cmp	f--t 0 int4 bpchar,bpchar
btcharcmp	f--t 0 int4 char,char
btequalimage	f--t 0 bool oid
btfloat48cmp	f--t 0 int4 float4,float8
btfloat4cmp	f--t 0 int4 float4,float4
btfloat84cmp	f--t 0 int4 float8,float4
btfloat8cmp	f--t 0 int4 float8,float8
btint24cmp	f--t 0 int4 int2,int4
btint28cmp	f--t 0 int4 int2,int8
btint2cmp	f--t 0 int4 int2,int2
btint42cmp	f--t 0 int4 int4,int2
btint48cmp	f--t 0 int4 int4,int8
btint4cmp	f--t 0 int4 int4,int4
btint82cmp	f--t 0 int4 int8,int2
btint84cmp	f--t 0 int4 int8,int4
btint8cmp	f--t 0 int4 int8,int8
btnamecmp	f--t 0 int4 name,name
btnametextcmp	f--t 0 int4 name,text
btoid8cmp	f--t 0 int4 oid8,oid8
btoidcmp	f--t 0 int4 oid,oid
btoidvectorcmp	f--t 0 int4 oidvector,oidvector
btrecordcmp	f--t 0 int4 record,record
btrecordimagecmp	f--t 0 int4 record,record
btrim	f--t 0 text text,text;f--t 0 text text;f--t 0 bytea bytea,bytea
bttext_pattern_cmp	f--t 0 int4 text,text
bttextcmp	f--t 0 int4 text,text
bttextnamecmp	f--t 0 int4 text,name
bttidcmp	f--t 0 int4 tid,tid
btvarstrequalimage	f--t 0 bool oid
bytea	f--t 0 bytea int2;f--t 0 bytea int4;f--t 0 bytea int8;f--t 0 bytea uuid
bytea_larger	f--t 0 bytea bytea,bytea
bytea_smaller	f--t 0 bytea bytea,bytea
byteacat	f--t 0 bytea bytea,bytea
byteacmp	f--t 0 int4 bytea,bytea
byteaeq	f--t 0 bool bytea,bytea
byteage	f--t 0 bool bytea,bytea
byteagt	f--t 0 bool bytea,bytea
byteain	f--t 0 bytea cstring
byteale	f--t 0 bool bytea,bytea
bytealike	f--t 0 bool bytea,bytea
bytealt	f--t 0 bool bytea,bytea
byteane	f--t 0 bool bytea,bytea
byteanlike	f--t 0 bool bytea,bytea
byteaout	f--t 0 cstring bytea
byteasend	f--t 0 bytea bytea
cardinality	f--t 0 int4 anyarray
casefold	f--t 0 text text
cash_cmp	f--t 0 int4 money,money
cash_div_cash	f--t 0 float8 money,money
cash_div_flt4	f--t 0 money money,float4
cash_div_flt8	f--t 0 money money,float8
cash_div_int2	f--t 0 money money,int2
cash_div_int4	f--t 0 money money,int4
cash_div_int8	f--t 0 money money,int8
cash_eq	f--t 0 bool money,money
cash_ge	f--t 0 bool money,money
cash_gt	f--t 0 bool money,money
cash_in	f--t 0 money cstring
cash_le	f--t 0 bool money,money
cash_lt	f--t 0 bool money,money
cash_mi	f--t 0 money money,money
cash_mul_flt4	f--t 0 money money,float4
cash_mul_flt8	f--t 0 money money,float8
cash_mul_int2	f--t 0 money money,int2
cash_mul_int4	f--t 0 money money,int4
cash_mul_int8	f--t 0 money money,int8
cash_ne	f--t 0 bool money,money
cash_out	f--t 0 cstring money
cash_pl	f--t 0 money money,money
cash_send	f--t 0 bytea money
cash_words	f--t 0 text money
cashlarger	f--t 0 money money,money
cashsmaller	f--t 0 money money,money
cbrt	f--t 0 float8 float8
ceil	f--t 0 float8 float8;f--t 0 numeric numeric
ceiling	f--t 0 float8 float8;f--t 0 numeric numeric
center	f--t 0 point box;f--t 0 point circle
char	f--t 0 char int4;f--t 0 char text
char_length	f--t 0 int4 bpchar;f--t 0 int4 text
character_length	f--t 0 int4 bpchar;f--t 0 int4 text
chareq	f--t 0 bool char,char
charge	f--t 0 bool char,char
chargt	f--t 0 bool char,char
charin	f--t 0 char cstring
charle	f--t 0 bool char,char
charlt	f--t 0 bool char,char
charne	f--t 0 bool char,char
charout	f--t 0 cstring char
charsend	f--t 0 bytea char
chr	f--t 0 text int4
cideq	f--t 0 bool cid,cid
cidin	f--t 0 cid cstring
cidout	f--t 0 cstring cid
cidr	f--t 0 cidr inet
cidr_in	f--t 0 cidr cstring
cidr_out	f--t 0 cstring cidr
cidr_send	f--t 0 bytea cidr
cidsend	f--t 0 bytea cid
circle	f--t 0 circle point,float8;f--t 0 circle polygon;f--t 0 circle box
circle_above	f--t 0 bool circle,circle
circle_add_pt	f--t 0 circle circle,point
circle_below	f--t 0 bool circle,circle
circle_center	f--t 0 point circle
circle_contain	f--t 0 bool circle,circle
circle_contain_pt	f--t 0 bool circle,point
circle_contained	f--t 0 bool circle,circle
circle_distance	f--t 0 float8 circle,circle
circle_div_pt	f--t 0 circle circle,point
circle_eq	f--t 0 bool circle,circle
circle_ge	f--t 0 bool circle,circle
circle_gt	f--t 0 bool circle,circle
circle_in	f--t 0 circle cstring
circle_le	f--t 0 bool circle,circle
circle_left	f--t 0 bool circle,circle
circle_lt	f--t 0 bool circle,circle
circle_mul_pt	f--t 0 circle circle,point
circle_ne	f--t 0 bool circle,circle
circle_out	f--t 0 cstring circle
circle_overabove	f--t 0 bool circle,circle
circle_overbelow	f--t 0 bool circle,circle
circle_overlap	f--t 0 bool circle,circle
circle_overleft	f--t 0 bool circle,circle
circle_overright	f--t 0 bool circle,circle
circle_right	f--t 0 bool circle,circle
circle_same	f--t 0 bool circle,circle
circle_send	f--t 0 bytea circle
circle_sub_pt	f--t 0 circle circle,point
clock_timestamp	f--t 0 timestamptz -
close_ls	f--t 0 point line,lseg
close_lseg	f--t 0 point lseg,lseg
close_pb	f--t 0 point point,box
close_pl	f--t 0 point point,line
close_ps	f--t 0 point point,lseg
close_sb	f--t 0 point lseg,box
col_description	f--t 0 text oid,int4
concat	f-v- 0 text any
concat_ws	f-v- 0 text text,any
convert	f--t 0 bytea bytea,name,name
convert_from	f--t 0 text bytea,name
convert_to	f--t 0 bytea text,name
corr	a--- 0 float8 float8,float8
cos	f--t 0 float8 float8
cosd	f--t 0 float8 float8
cosh	f--t 0 float8 float8
cot	f--t 0 float8 float8
cotd	f--t 0 float8 float8
count	a--- 0 int8 any;a--- 0 int8 -
covar_pop	a--- 0 float8 float8,float8
covar_samp	a--- 0 float8 float8,float8
crc32	f--t 0 int8 bytea
crc32c	f--t 0 int8 bytea
cstring_in	f--t 0 cstring cstring
cstring_out	f--t 0 cstring cstring
cstring_send	f--t 0 bytea cstring
cume_dist	w--- 0 float8 -;h-v- 0 float8 any
current_database	f--t 0 name -
current_query	f--- 0 text -
current_schema	f--t 0 name -
current_schemas	f--t 0 _name bool
current_setting	f--t 0 text text;f--t 0 text text,bool
current_user	f--t 0 name -
currtid2	f--t 0 tid text,tid
currval	f--t 0 int8 regclass
cursor_to_xml	f--t 0 xml refcursor,int4,bool,bool,text cursor,count,nulls,tableforest,targetns
cursor_to_xmlschema	f--t 0 xml refcursor,bool,bool,text cursor,nulls,tableforest,targetns
database_to_xml	f--t 0 xml bool,bool,text nulls,tableforest,targetns
database_to_xml_and_xmlschema	f--t 0 xml bool,bool,text nulls,tableforest,targetns
database_to_xmlschema	f--t 0 xml bool,bool,text nulls,tableforest,targetns
date	f--t 0 date timestamptz;f--t 0 date timestamp
date_add	f--t 0 timestamptz timestamptz,interval;f--t 0 timestamptz timestamptz,interval,text
date_bin	f--t 0 timestamp interval,timestamp,timestamp;f--t 0 timestamptz interval,timestamptz,timestamptz
date_cmp	f--t 0 int4 date,date
date_cmp_timestamp	f--t 0 int4 date,timestamp
date_cmp_timestamptz	f--t 0 int4 date,timestamptz
date_eq	f--t 0 bool date,date
date_eq_timestamp	f--t 0 bool date,timestamp
date_eq_timestamptz	f--t 0 bool date,timestamptz
date_ge	f--t 0 bool date,date
date_ge_timestamp	f--t 0 bool date,timestamp
date_ge_timestamptz	f--t 0 bool date,timestamptz
date_gt	f--t 0 bool date,date
date_gt_timestamp	f--t 0 bool date,timestamp
date_gt_timestamptz	f--t 0 bool date,timestamptz
date_in	f--t 0 date cstring
date_larger	f--t 0 date date,date
date_le	f--t 0 bool date,date
date_le_timestamp	f--t 0 bool date,timestamp
date_le_timestamptz	f--t 0 bool date,timestamptz
date_lt	f--t 0 bool date,date
date_lt_timestamp	f--t 0 bool date,timestamp
date_lt_timestamptz	f--t 0 bool date,timestamptz
date_mi	f--t 0 int4 date,date
date_mi_interval	f--t 0 timestamp date,interval
date_mii	f--t 0 date date,int4
date_ne	f--t 0 bool date,date
date_ne_timestamp	f--t 0 bool date,timestamp
date_ne_timestamptz	f--t 0 bool date,timestamptz
date_out	f--t 0 cstring date
date_part	f--t 0 float8 text,timestamptz;f--t 0 float8 text,interval;f--t 0 float8 text,timetz;f--t 0 float8 text,date;f--t 0 float8 text,time;f--t 0 float8 text,timestamp
date_pl_interval	f--t 0 timestamp date,interval
date_pli	f--t 0 date date,int4
date_send	f--t 0 bytea date
date_smaller	f--t 0 date date,date
date_subtract	f--t 0 timestamptz timestamptz,interval;f--t 0 timestamptz timestamptz,interval,text
date_trunc	f--t 0 timestamptz text,timestamptz;f--t 0 timestamptz text,timestamptz,text;f--t 0 interval text,interval;f--t 0 timestamp text,timestamp
datemultirange	f--t 0 datemultirange -;f--t 0 datemultirange daterange;f-vt 0 datemultirange _daterange
daterange	f--- 0 daterange date,date;f--- 0 daterange date,date,text
daterange_canonical	f--t 0 daterange daterange
daterange_subdiff	f--t 0 float8 date,date
datetime_pl	f--t 0 timestamp date,time
datetimetz_pl	f--t 0 timestamptz date,timetz
dcbrt	f--t 0 float8 float8
decode	f--t 0 bytea text,text
degrees	f--t 0 float8 float8
dense_rank	w--- 0 int8 -;h-v- 0 int8 any
dexp	f--t 0 float8 float8
diagonal	f--t 0 lseg box
diameter	f--t 0 float8 circle
dist_bp	f--t 0 float8 box,point
dist_bs	f--t 0 float8 box,lseg
dist_cpoint	f--t 0 float8 circle,point
dist_cpoly	f--t 0 float8 circle,polygon
dist_lp	f--t 0 float8 line,point
dist_ls	f--t 0 float8 line,lseg
dist_pathp	f--t 0 float8 path,point
dist_pb	f--t 0 float8 point,box
dist_pc	f--t 0 float8 point,circle
dist_pl	f--t 0 float8 point,line
dist_polyc	f--t 0 float8 polygon,circle
dist_polyp	f--t 0 float8 polygon,point
dist_ppath	f--t 0 float8 point,path
dist_ppoly	f--t 0 float8 point,polygon
dist_ps	f--t 0 float8 point,lseg
dist_sb	f--t 0 float8 lseg,box
dist_sl	f--t 0 float8 lseg,line
dist_sp	f--t 0 float8 lseg,point
div	f--t 0 numeric numeric,numeric
dlog1	f--t 0 float8 float8
dlog10	f--t 0 float8 float8
domain_in	f--- 0 any cstring,oid,int4
dpow	f--t 0 float8 float8,float8
dround	f--t 0 float8 float8
dsqrt	f--t 0 float8 float8
dtrunc	f--t 0 float8 float8
elem_contained_by_multirange	f--t 0 bool anyelement,anymultirange
elem_contained_by_range	f--t 0 bool anyelement,anyrange
encode	f--t 0 text bytea,text
enum_cmp	f--t 0 int4 anyenum,anyenum
enum_eq	f--t 0 bool anyenum,anyenum
enum_first	f--- 0 anyenum anyenum
enum_ge	f--t 0 bool anyenum,anyenum
enum_gt	f--t 0 bool anyenum,anyenum
enum_in	f--t 0 anyenum cstring,oid
enum_larger	f--t 0 anyenum anyenum,anyenum
enum_last	f--- 0 anyenum anyenum
enum_le	f--t 0 bool anyenum,anyenum
enum_lt	f--t 0 bool anyenum,anyenum
enum_ne	f--t 0 bool anyenum,anyenum
enum_out	f--t 0 cstring anyenum
enum_range	f--- 0 anyarray anyenum,anyenum;f--- 0 anyarray anyenum
enum_send	f--t 0 bytea anyenum
enum_smaller	f--t 0 anyenum anyenum,anyenum
erf	f--t 0 float8 float8
erfc	f--t 0 float8 float8
error_on_null	f--- 0 anyelement anyelement
every	a--- 0 bool bool
exp	f--t 0 float8 float8;f--t 0 numeric numeric
extract	f--t 0 numeric text,timestamptz;f--t 0 numeric text,interval;f--t 0 numeric text,timetz;f--t 0 numeric text,date;f--t 0 numeric text,time;f--t 0 numeric text,timestamp
factorial	f--t 0 numeric int8
family	f--t 0 int4 inet
fdw_handler_in	f--- 0 fdw_handler cstring
fdw_handler_out	f--t 0 cstring fdw_handler
first_value	w--t 0 anyelement anyelement
float4	f--t 0 float4 int2;f--t 0 float4 float8;f--t 0 float4 int4;f--t 0 float4 int8;f--t 0 float4 numeric;f--t 0 float4 jsonb
float48div	f--t 0 float8 float4,float8
float48eq	f--t 0 bool float4,float8
float48ge	f--t 0 bool float4,float8
float48gt	f--t 0 bool float4,float8
float48le	f--t 0 bool float4,float8
float48lt	f--t 0 bool float4,float8
float48mi	f--t 0 float8 float4,float8
float48mul	f--t 0 float8 float4,float8
float48ne	f--t 0 bool float4,float8
float48pl	f--t 0 float8 float4,float8
float4_accum	f--t 0 _float8 _float8,float4
float4abs	f--t 0 float4 float4
float4div	f--t 0 float4 float4,float4
float4eq	f--t 0 bool float4,float4
float4ge	f--t 0 bool float4,float4
float4gt	f--t 0 bool float4,float4
float4in	f--t 0 float4 cstring
float4larger	f--t 0 float4 float4,float4
float4le	f--t 0 bool float4,float4
float4lt	f--t 0 bool float4,float4
float4mi	f--t 0 float4 float4,float4
float4mul	f--t 0 float4 float4,float4
float4ne	f--t 0 bool float4,float4
float4out	f--t 0 cstring float4
float4pl	f--t 0 float4 float4,float4
float4send	f--t 0 bytea float4
float4smaller	f--t 0 float4 float4,float4
float4um	f--t 0 float4 float4
float4up	f--t 0 float4 float4
float8	f--t 0 float8 int2;f--t 0 float8 float4;f--t 0 float8 int4;f--t 0 float8 int8;f--t 0 float8 numeric;f--t 0 float8 jsonb
float84div	f--t 0 float8 float8,float4
float84eq	f--t 0 bool float8,float4
float84ge	f--t 0 bool float8,float4
float84gt	f--t 0 bool float8,float4
float84le	f--t 0 bool float8,float4
float84lt	f--t 0 bool float8,float4
float84mi	f--t 0 float8 float8,float4
float84mul	f--t 0 float8 float8,float4
float84ne	f--t 0 bool float8,float4
float84pl	f--t 0 float8 float8,float4
float8_accum	f--t 0 _float8 _float8,float8
float8_avg	f--t 0 float8 _float8
float8_combine	f--t 0 _float8 _float8,_float8
float8_corr	f--t 0 float8 _float8
float8_covar_pop	f--t 0 float8 _float8
float8_covar_samp	f--t 0 float8 _float8
float8_regr_accum	f--t 0 _float8 _float8,float8,float8
float8_regr_avgx	f--t 0 float8 _float8
float8_regr_avgy	f--t 0 float8 _float8
float8_regr_combine	f--t 0 _float8 _float8,_float8
float8_regr_intercept	f--t 0 float8 _float8
float8_regr_r2	f--t 0 float8 _float8
float8_regr_slope	f--t 0 float8 _float8
float8_regr_sxx	f--t 0 float8 _float8
float8_regr_sxy	f--t 0 float8 _float8
float8_regr_syy	f--t 0 float8 _float8
float8_stddev_pop	f--t 0 float8 _float8
float8_stddev_samp	f--t 0 float8 _float8
float8_var_pop	f--t 0 float8 _float8
float8_var_samp	f--t 0 float8 _float8
float8abs	f--t 0 float8 float8
float8div	f--t 0 float8 float8,float8
float8eq	f--t 0 bool float8,float8
float8ge	f--t 0 bool float8,float8
float8gt	f--t 0 bool float8,float8
float8in	f--t 0 float8 cstring
float8larger	f--t 0 float8 float8,float8
float8le	f--t 0 bool float8,float8
float8lt	f--t 0 bool float8,float8
float8mi	f--t 0 float8 float8,float8
float8mul	f--t 0 float8 float8,float8
float8ne	f--t 0 bool float8,float8
float8out	f--t 0 cstring float8
float8pl	f--t 0 float8 float8,float8
float8send	f--t 0 bytea float8
float8smaller	f--t 0 float8 float8,float8
float8um	f--t 0 float8 float8
float8up	f--t 0 float8 float8
floor	f--t 0 float8 float8;f--t 0 numeric numeric
flt4_mul_cash	f--t 0 money float4,money
flt8_mul_cash	f--t 0 money float8,money
fmgr_c_validator	f--t 0 void oid
fmgr_internal_validator	f--t 0 void oid
fmgr_sql_validator	f--t 0 void oid
format	f-v- 0 text text,any;f--- 0 text text
format_type	f--- 0 text oid,int4
gamma	f--t 0 float8 float8
gcd	f--t 0 int4 int4,int4;f--t 0 int8 int8,int8;f--t 0 numeric numeric,numeric
gen_random_uuid	f--t 0 uuid -
generate_series	fs-t 0 int4 int4,int4,int4;fs-t 0 int4 int4,int4;fs-t 0 int8 int8,int8,int8;fs-t 0 int8 int8,int8;fs-t 0 numeric numeric,numeric,numeric;fs-t 0 numeric numeric,numeric;fs-t 0 timestamp timestamp,timestamp,interval;fs-t 0 timestamptz timestamptz,timestamptz,interval;fs-t 0 timestamptz timestamptz,timestamptz,interval,text
generate_subscripts	fs-t 0 int4 anyarray,int4,bool;fs-t 0 int4 anyarray,int4
get_bit	f--t 0 int4 bytea,int8;f--t 0 int4 bit,int4
get_byte	f--t 0 int4 bytea,int4
get_current_ts_config	f--t 0 regconfig -
getdatabaseencoding	f--t 0 name -
getpgusername	f--t 0 name -
gin_clean_pending_list	f--t 0 int8 regclass
gin_cmp_tslexeme	f--t 0 int4 text,text
gin_compare_jsonb	f--t 0 int4 text,text
gist_translate_cmptype_common	f--t 0 int2 int4
gtsvectorin	f--t 0 gtsvector cstring
gtsvectorout	f--t 0 cstring gtsvector
has_any_column_privilege	f--t 0 bool name,text,text;f--t 0 bool name,oid,text;f--t 0 bool oid,text,text;f--t 0 bool oid,oid,text;f--t 0 bool text,text;f--t 0 bool oid,text
has_column_privilege	f--t 0 bool name,text,text,text;f--t 0 bool name,text,int2,text;f--t 0 bool name,oid,text,text;f--t 0 bool name,oid,int2,text;f--t 0 bool oid,text,text,text;f--t 0 bool oid,text,int2,text;f--t 0 bool oid,oid,text,text;f--t 0 bool oid,oid,int2,text;f--t 0 bool text,text,text;f--t 0 bool text,int2,text;f--t 0 bool oid,text,text;f--t 0 bool oid,int2,text
has_database_privilege	f--t 0 bool name,text,text;f--t 0 bool name,oid,text;f--t 0 bool oid,text,text;f--t 0 bool oid,oid,text;f--t 0 bool text,text;f--t 0 bool oid,text
has_foreign_data_wrapper_privilege	f--t 0 bool name,text,text;f--t 0 bool name,oid,text;f--t 0 bool oid,text,text;f--t 0 bool oid,oid,text;f--t 0 bool text,text;f--t 0 bool oid,text
has_function_privilege	f--t 0 bool name,text,text;f--t 0 bool name,oid,text;f--t 0 bool oid,text,text;f--t 0 bool oid,oid,text;f--t 0 bool text,text;f--t 0 bool oid,text
has_language_privilege	f--t 0 bool name,text,text;f--t 0 bool name,oid,text;f--t 0 bool oid,text,text;f--t 0 bool oid,oid,text;f--t 0 bool text,text;f--t 0 bool oid,text
has_largeobject_privilege	f--t 0 bool name,oid,text;f--t 0 bool oid,text;f--t 0 bool oid,oid,text
has_parameter_privilege	f--t 0 bool name,text,text;f--t 0 bool oid,text,text;f--t 0 bool text,text
has_schema_privilege	f--t 0 bool name,text,text;f--t 0 bool name,oid,text;f--t 0 bool oid,text,text;f--t 0 bool oid,oid,text;f--t 0 bool text,text;f--t 0 bool oid,text
has_sequence_privilege	f--t 0 bool name,text,text;f--t 0 bool name,oid,text;f--t 0 bool oid,text,text;f--t 0 bool oid,oid,text;f--t 0 bool text,text;f--t 0 bool oid,text
has_server_privilege	f--t 0 bool name,text,text;f--t 0 bool name,oid,text;f--t 0 bool oid,text,text;f--t 0 bool oid,oid,text;f--t 0 bool text,text;f--t 0 bool oid,text
has_table_privilege	f--t 0 bool name,text,text;f--t 0 bool name,oid,text;f--t 0 bool oid,text,text;f--t 0 bool oid,oid,text;f--t 0 bool text,text;f--t 0 bool oid,text
has_tablespace_privilege	f--t 0 bool name,text,text;f--t 0 bool name,oid,text;f--t 0 bool oid,text,text;f--t 0 bool oid,oid,text;f--t 0 bool text,text;f--t 0 bool oid,text
has_type_privilege	f--t 0 bool name,text,text;f--t 0 bool name,oid,text;f--t 0 bool oid,text,text;f--t 0 bool oid,oid,text;f--t 0 bool text,text;f--t 0 bool oid,text
hash_aclitem	f--t 0 int4 aclitem
hash_aclitem_extended	f--t 0 int8 aclitem,int8
hash_array	f--t 0 int4 anyarray
hash_array_extended	f--t 0 int8 anyarray,int8
hash_multirange	f--t 0 int4 anymultirange
hash_multirange_extended	f--t 0 int8 anymultirange,int8
hash_numeric	f--t 0 int4 numeric
hash_numeric_extended	f--t 0 int8 numeric,int8
hash_range	f--t 0 int4 anyrange
hash_range_extended	f--t 0 int8 anyrange,int8
hash_record	f--t 0 int4 record
hash_record_extended	f--t 0 int8 record,int8
hashbool	f--t 0 int4 bool
hashboolextended	f--t 0 int8 bool,int8
hashbpchar	f--t 0 int4 bpchar
hashbpcharextended	f--t 0 int8 bpchar,int8
hashbytea	f--t 0 int4 bytea
hashbyteaextended	f--t 0 int8 bytea,int8
hashchar	f--t 0 int4 char
hashcharextended	f--t 0 int8 char,int8
hashcid	f--t 0 int4 cid
hashcidextended	f--t 0 int8 cid,int8
hashdate	f--t 0 int4 date
hashdateextended	f--t 0 int8 date,int8
hashenum	f--t 0 int4 anyenum
hashenumextended	f--t 0 int8 anyenum,int8
hashfloat4	f--t 0 int4 float4
hashfloat4extended	f--t 0 int8 float4,int8
hashfloat8	f--t 0 int4 float8
hashfloat8extended	f--t 0 int8 float8,int8
hashinet	f--t 0 int4 inet
hashinetextended	f--t 0 int8 inet,int8
hashint2	f--t 0 int4 int2
hashint2extended	f--t 0 int8 int2,int8
hashint4	f--t 0 int4 int4
hashint4extended	f--t 0 int8 int4,int8
hashint8	f--t 0 int4 int8
hashint8extended	f--t 0 int8 int8,int8
hashmacaddr	f--t 0 int4 macaddr
hashmacaddr8	f--t 0 int4 macaddr8
hashmacaddr8extended	f--t 0 int8 macaddr8,int8
hashmacaddrextended	f--t 0 int8 macaddr,int8
hashname	f--t 0 int4 name
hashnameextended	f--t 0 int8 name,int8
hashoid	f--t 0 int4 oid
hashoid8	f--t 0 int4 oid8
hashoid8extended	f--t 0 int8 oid8,int8
hashoidextended	f--t 0 int8 oid,int8
hashoidvector	f--t 0 int4 oidvector
hashoidvectorextended	f--t 0 int8 oidvector,int8
hashtext	f--t 0 int4 text
hashtextextended	f--t 0 int8 text,int8
hashtid	f--t 0 int4 tid
hashtidextended	f--t 0 int8 tid,int8
hashxid	f--t 0 int4 xid
hashxid8	f--t 0 int4 xid8
hashxid8extended	f--t 0 int8 xid8,int8
hashxidextended	f--t 0 int8 xid,int8
height	f--t 0 float8 box
host	f--t 0 text inet
hostmask	f--t 0 inet inet
icu_unicode_version	f--t 0 text -
in_range	f--t 0 bool int8,int8,int8,bool,bool;f--t 0 bool int4,int4,int8,bool,bool;f--t 0 bool int4,int4,int4,bool,bool;f--t 0 bool int4,int4,int2,bool,bool;f--t 0 bool int2,int2,int8,bool,bool;f--t 0 bool int2,int2,int4,bool,bool;f--t 0 bool int2,int2,int2,bool,bool;f--t 0 bool float8,float8,float8,bool,bool;f--t 0 bool float4,float4,float8,bool,bool;f--t 0 bool numeric,numeric,numeric,bool,bool;f--t 0 bool date,date,interval,bool,bool;f--t 0 bool timestamp,timestamp,interval,bool,bool;f--t 0 bool timestamptz,timestamptz,interval,bool,bool;f--t 0 bool interval,interval,interval,bool,bool;f--t 0 bool time,time,interval,bool,bool;f--t 0 bool timetz,timetz,interval,bool,bool
index_am_handler_in	f--- 0 index_am_handler cstring
index_am_handler_out	f--t 0 cstring index_am_handler
inet_client_addr	f--- 0 inet -
inet_client_port	f--- 0 int4 -
inet_in	f--t 0 inet cstring
inet_merge	f--t 0 cidr inet,inet
inet_out	f--t 0 cstring inet
inet_same_family	f--t 0 bool inet,inet
inet_send	f--t 0 bytea inet
inet_server_addr	f--- 0 inet -
inet_server_port	f--- 0 int4 -
inetand	f--t 0 inet inet,inet
inetmi	f--t 0 int8 inet,inet
inetmi_int8	f--t 0 inet inet,int8
inetnot	f--t 0 inet inet
inetor	f--t 0 inet inet,inet
inetpl	f--t 0 inet inet,int8
initcap	f--t 0 text text
int2	f--t 0 int2 float8;f--t 0 int2 float4;f--t 0 int2 int4;f--t 0 int2 bytea;f--t 0 int2 int8;f--t 0 int2 numeric;f--t 0 int2 jsonb
int24div	f--t 0 int4 int2,int4
int24eq	f--t 0 bool int2,int4
int24ge	f--t 0 bool int2,int4
int24gt	f--t 0 bool int2,int4
int24le	f--t 0 bool int2,int4
int24lt	f--t 0 bool int2,int4
int24mi	f--t 0 int4 int2,int4
int24mul	f--t 0 int4 int2,int4
int24ne	f--t 0 bool int2,int4
int24pl	f--t 0 int4 int2,int4
int28div	f--t 0 int8 int2,int8
int28eq	f--t 0 bool int2,int8
int28ge	f--t 0 bool int2,int8
int28gt	f--t 0 bool int2,int8
int28le	f--t 0 bool int2,int8
int28lt	f--t 0 bool int2,int8
int28mi	f--t 0 int8 int2,int8
int28mul	f--t 0 int8 int2,int8
int28ne	f--t 0 bool int2,int8
int28pl	f--t 0 int8 int2,int8
int2_avg_accum	f--t 0 _int8 _int8,int2
int2_avg_accum_inv	f--t 0 _int8 _int8,int2
int2_mul_cash	f--t 0 money int2,money
int2_sum	f--- 0 int8 int8,int2
int2abs	f--t 0 int2 int2
int2and	f--t 0 int2 int2,int2
int2div	f--t 0 int2 int2,int2
int2eq	f--t 0 bool int2,int2
int2ge	f--t 0 bool int2,int2
int2gt	f--t 0 bool int2,int2
int2in	f--t 0 int2 cstring
int2int4_sum	f--t 0 int8 _int8
int2larger	f--t 0 int2 int2,int2
int2le	f--t 0 bool int2,int2
int2lt	f--t 0 bool int2,int2
int2mi	f--t 0 int2 int2,int2
int2mod	f--t 0 int2 int2,int2
int2mul	f--t 0 int2 int2,int2
int2ne	f--t 0 bool int2,int2
int2not	f--t 0 int2 int2
int2or	f--t 0 int2 int2,int2
int2out	f--t 0 cstring int2
int2pl	f--t 0 int2 int2,int2
int2send	f--t 0 bytea int2
int2shl	f--t 0 int2 int2,int4
int2shr	f--t 0 int2 int2,int4
int2smaller	f--t 0 int2 int2,int2
int2um	f--t 0 int2 int2
int2up	f--t 0 int2 int2
int2vectorin	f--t 0 int2vector cstring
int2vectorout	f--t 0 cstring int2vector
int2vectorsend	f--t 0 bytea int2vector
int2xor	f--t 0 int2 int2,int2
int4	f--t 0 int4 char;f--t 0 int4 int2;f--t 0 int4 float8;f--t 0 int4 float4;f--t 0 int4 bytea;f--t 0 int4 int8;f--t 0 int4 bit;f--t 0 int4 numeric;f--t 0 int4 jsonb;f--t 0 int4 bool
int42div	f--t 0 int4 int4,int2
int42eq	f--t 0 bool int4,int2
int42ge	f--t 0 bool int4,int2
int42gt	f--t 0 bool int4,int2
int42le	f--t 0 bool int4,int2
int42lt	f--t 0 bool int4,int2
int42mi	f--t 0 int4 int4,int2
int42mul	f--t 0 int4 int4,int2
int42ne	f--t 0 bool int4,int2
int42pl	f--t 0 int4 int4,int2
int48div	f--t 0 int8 int4,int8
int48eq	f--t 0 bool int4,int8
int48ge	f--t 0 bool int4,int8
int48gt	f--t 0 bool int4,int8
int48le	f--t 0 bool int4,int8
int48lt	f--t 0 bool int4,int8
int48mi	f--t 0 int8 int4,int8
int48mul	f--t 0 int8 int4,int8
int48ne	f--t 0 bool int4,int8
int48pl	f--t 0 int8 int4,int8
int4_avg_accum	f--t 0 _int8 _int8,int4
int4_avg_accum_inv	f--t 0 _int8 _int8,int4
int4_avg_combine	f--t 0 _int8 _int8,_int8
int4_mul_cash	f--t 0 money int4,money
int4_sum	f--- 0 int8 int8,int4
int4abs	f--t 0 int4 int4
int4and	f--t 0 int4 int4,int4
int4div	f--t 0 int4 int4,int4
int4eq	f--t 0 bool int4,int4
int4ge	f--t 0 bool int4,int4
int4gt	f--t 0 bool int4,int4
int4in	f--t 0 int4 cstring
int4inc	f--t 0 int4 int4
int4larger	f--t 0 int4 int4,int4
int4le	f--t 0 bool int4,int4
int4lt	f--t 0 bool int4,int4
int4mi	f--t 0 int4 int4,int4
int4mod	f--t 0 int4 int4,int4
int4mul	f--t 0 int4 int4,int4
int4multirange	f--t 0 int4multirange -;f--t 0 int4multirange int4range;f-vt 0 int4multirange _int4range
int4ne	f--t 0 bool int4,int4
int4not	f--t 0 int4 int4
int4or	f--t 0 int4 int4,int4
int4out	f--t 0 cstring int4
int4pl	f--t 0 int4 int4,int4
int4range	f--- 0 int4range int4,int4;f--- 0 int4range int4,int4,text
int4range_canonical	f--t 0 int4range int4range
int4range_subdiff	f--t 0 float8 int4,int4
int4send	f--t 0 bytea int4
int4shl	f--t 0 int4 int4,int4
int4shr	f--t 0 int4 int4,int4
int4smaller	f--t 0 int4 int4,int4
int4um	f--t 0 int4 int4
int4up	f--t 0 int4 int4
int4xor	f--t 0 int4 int4,int4
int8	f--t 0 int8 bytea;f--t 0 int8 int4;f--t 0 int8 float8;f--t 0 int8 float4;f--t 0 int8 int2;f--t 0 int8 oid;f--t 0 int8 numeric;f--t 0 int8 jsonb;f--t 0 int8 bit
int82div	f--t 0 int8 int8,int2
int82eq	f--t 0 bool int8,int2
int82ge	f--t 0 bool int8,int2
int82gt	f--t 0 bool int8,int2
int82le	f--t 0 bool int8,int2
int82lt	f--t 0 bool int8,int2
int82mi	f--t 0 int8 int8,int2
int82mul	f--t 0 int8 int8,int2
int82ne	f--t 0 bool int8,int2
int82pl	f--t 0 int8 int8,int2
int84div	f--t 0 int8 int8,int4
int84eq	f--t 0 bool int8,int4
int84ge	f--t 0 bool int8,int4
int84gt	f--t 0 bool int8,int4
int84le	f--t 0 bool int8,int4
int84lt	f--t 0 bool int8,int4
int84mi	f--t 0 int8 int8,int4
int84mul	f--t 0 int8 int8,int4
int84ne	f--t 0 bool int8,int4
int84pl	f--t 0 int8 int8,int4
int8_avg	f--t 0 numeric _int8
int8_mul_cash	f--t 0 money int8,money
int8_sum	f--- 0 numeric numeric,int8
int8abs	f--t 0 int8 int8
int8and	f--t 0 int8 int8,int8
int8dec	f--t 0 int8 int8
int8dec_any	f--t 0 int8 int8,any
int8div	f--t 0 int8 int8,int8
int8eq	f--t 0 bool int8,int8
int8ge	f--t 0 bool int8,int8
int8gt	f--t 0 bool int8,int8
int8in	f--t 0 int8 cstring
int8inc	f--t 0 int8 int8
int8inc_any	f--t 0 int8 int8,any
int8inc_float8_float8	f--t 0 int8 int8,float8,float8
int8larger	f--t 0 int8 int8,int8
int8le	f--t 0 bool int8,int8
int8lt	f--t 0 bool int8,int8
int8mi	f--t 0 int8 int8,int8
int8mod	f--t 0 int8 int8,int8
int8mul	f--t 0 int8 int8,int8
int8multirange	f--t 0 int8multirange -;f--t 0 int8multirange int8range;f-vt 0 int8multirange _int8range
int8ne	f--t 0 bool int8,int8
int8not	f--t 0 int8 int8
int8or	f--t 0 int8 int8,int8
int8out	f--t 0 cstring int8
int8pl	f--t 0 int8 int8,int8
int8pl_inet	f--t 0 inet int8,inet
int8range	f--- 0 int8range int8,int8;f--- 0 int8range int8,int8,text
int8range_canonical	f--t 0 int8range int8range
int8range_subdiff	f--t 0 float8 int8,int8
int8send	f--t 0 bytea int8
int8shl	f--t 0 int8 int8,int4
int8shr	f--t 0 int8 int8,int4
int8smaller	f--t 0 int8 int8,int8
int8um	f--t 0 int8 int8
int8up	f--t 0 int8 int8
int8xor	f--t 0 int8 int8,int8
integer_pl_date	f--t 0 date int4,date
inter_lb	f--t 0 bool line,box
inter_sb	f--t 0 bool lseg,box
inter_sl	f--t 0 bool lseg,line
interval	f--t 0 interval interval,int4;f--t 0 interval time
interval_cmp	f--t 0 int4 interval,interval
interval_div	f--t 0 interval interval,float8
interval_eq	f--t 0 bool interval,interval
interval_ge	f--t 0 bool interval,interval
interval_gt	f--t 0 bool interval,interval
interval_hash	f--t 0 int4 interval
interval_hash_extended	f--t 0 int8 interval,int8
interval_in	f--t 0 interval cstring,oid,int4
interval_larger	f--t 0 interval interval,interval
interval_le	f--t 0 bool interval,interval
interval_lt	f--t 0 bool interval,interval
interval_mi	f--t 0 interval interval,interval
interval_mul	f--t 0 interval interval,float8
interval_ne	f--t 0 bool interval,interval
interval_out	f--t 0 cstring interval
interval_pl	f--t 0 interval interval,interval
interval_pl_date	f--t 0 timestamp interval,date
interval_pl_time	f--t 0 time interval,time
interval_pl_timestamp	f--t 0 timestamp interval,timestamp
interval_pl_timestamptz	f--t 0 timestamptz interval,timestamptz
interval_pl_timetz	f--t 0 timetz interval,timetz
interval_send	f--t 0 bytea interval
interval_smaller	f--t 0 interval interval,interval
interval_um	f--t 0 interval interval
intervaltypmodin	f--t 0 int4 _cstring
intervaltypmodout	f--t 0 cstring int4
is_normalized	f--t 1 bool text,text
isclosed	f--t 0 bool path
isempty	f--t 0 bool anyrange;f--t 0 bool anymultirange
isfinite	f--t 0 bool date;f--t 0 bool timestamptz;f--t 0 bool interval;f--t 0 bool timestamp
ishorizontal	f--t 0 bool point,point;f--t 0 bool lseg;f--t 0 bool line
isopen	f--t 0 bool path
isparallel	f--t 0 bool lseg,lseg;f--t 0 bool line,line
isperp	f--t 0 bool lseg,lseg;f--t 0 bool line,line
isvertical	f--t 0 bool point,point;f--t 0 bool lseg;f--t 0 bool line
json_agg	a--- 0 json anyelement
json_agg_strict	a--- 0 json anyelement
json_array_element	f--t 0 json json,int4 from_json,element_index
json_array_element_text	f--t 0 text json,int4 from_json,element_index
json_array_elements	fs-t 0 json json from_json value:json
json_array_elements_text	fs-t 0 text json from_json value:text
json_array_length	f--t 0 int4 json
json_build_array	f-v- 0 json any;f--- 0 json -
json_build_object	f-v- 0 json any;f--- 0 json -
json_each	fs-t 0 record json from_json key:text,value:json
json_each_text	fs-t 0 record json from_json key:text,value:text
json_extract_path	f-vt 0 json json,_text from_json,path_elems
json_extract_path_text	f-vt 0 text json,_text from_json,path_elems
json_in	f--t 0 json cstring
json_object	f--t 0 json _text;f--t 0 json _text,_text
json_object_agg	a--- 0 json any,any key,value
json_object_agg_strict	a--- 0 json any,any key,value
json_object_agg_unique	a--- 0 json any,any key,value
json_object_agg_unique_strict	a--- 0 json any,any key,value
json_object_field	f--t 0 json json,text from_json,field_name
json_object_field_text	f--t 0 text json,text from_json,field_name
json_object_keys	fs-t 0 text json
json_out	f--t 0 cstring json
json_populate_record	f--- 1 anyelement anyelement,json,bool base,from_json,use_json_as_text
json_populate_recordset	fs-- 1 anyelement anyelement,json,bool base,from_json,use_json_as_text
json_send	f--t 0 bytea json
json_strip_nulls	f--t 1 json json,bool target,strip_in_arrays
json_to_record	f--t 0 record json
json_to_recordset	fs-- 0 record json
json_to_tsvector	f--t 0 tsvector json,jsonb;f--t 0 tsvector regconfig,json,jsonb
json_typeof	f--t 0 text json
jsonb_agg	a--- 0 jsonb anyelement
jsonb_agg_strict	a--- 0 jsonb anyelement
jsonb_array_element	f--t 0 jsonb jsonb,int4 from_json,element_index
jsonb_array_element_text	f--t 0 text jsonb,int4 from_json,element_index
jsonb_array_elements	fs-t 0 jsonb jsonb from_json value:jsonb
jsonb_array_elements_text	fs-t 0 text jsonb from_json value:text
jsonb_array_length	f--t 0 int4 jsonb
jsonb_build_array	f-v- 0 jsonb any;f--- 0 jsonb -
jsonb_build_object	f-v- 0 jsonb any;f--- 0 jsonb -
jsonb_cmp	f--t 0 int4 jsonb,jsonb
jsonb_concat	f--t 0 jsonb jsonb,jsonb
jsonb_contained	f--t 0 bool jsonb,jsonb
jsonb_contains	f--t 0 bool jsonb,jsonb
jsonb_delete	f--t 0 jsonb jsonb,text;f--t 0 jsonb jsonb,int4;f-vt 0 jsonb jsonb,_text from_json,path_elems
jsonb_delete_path	f--t 0 jsonb jsonb,_text
jsonb_each	fs-t 0 record jsonb from_json key:text,value:jsonb
jsonb_each_text	fs-t 0 record jsonb from_json key:text,value:text
jsonb_eq	f--t 0 bool jsonb,jsonb
jsonb_exists	f--t 0 bool jsonb,text
jsonb_exists_all	f--t 0 bool jsonb,_text
jsonb_exists_any	f--t 0 bool jsonb,_text
jsonb_extract_path	f-vt 0 jsonb jsonb,_text from_json,path_elems
jsonb_extract_path_text	f-vt 0 text jsonb,_text from_json,path_elems
jsonb_ge	f--t 0 bool jsonb,jsonb
jsonb_gt	f--t 0 bool jsonb,jsonb
jsonb_hash	f--t 0 int4 jsonb
jsonb_hash_extended	f--t 0 int8 jsonb,int8
jsonb_in	f--t 0 jsonb cstring
jsonb_insert	f--t 1 jsonb jsonb,_text,jsonb,bool jsonb_in,path,replacement,insert_after
jsonb_le	f--t 0 bool jsonb,jsonb
jsonb_lt	f--t 0 bool jsonb,jsonb
jsonb_ne	f--t 0 bool jsonb,jsonb
jsonb_object	f--t 0 jsonb _text;f--t 0 jsonb _text,_text
jsonb_object_agg	a--- 0 jsonb any,any key,value
jsonb_object_agg_strict	a--- 0 jsonb any,any key,value
jsonb_object_agg_unique	a--- 0 jsonb any,any key,value
jsonb_object_agg_unique_strict	a--- 0 jsonb any,any key,value
jsonb_object_field	f--t 0 jsonb jsonb,text from_json,field_name
jsonb_object_field_text	f--t 0 text jsonb,text from_json,field_name
jsonb_object_keys	fs-t 0 text jsonb
jsonb_out	f--t 0 cstring jsonb
jsonb_path_exists	f--t 2 bool jsonb,jsonpath,jsonb,bool target,path,vars,silent
jsonb_path_exists_opr	f--t 0 bool jsonb,jsonpath
jsonb_path_exists_tz	f--t 2 bool jsonb,jsonpath,jsonb,bool target,path,vars,silent
jsonb_path_match	f--t 2 bool jsonb,jsonpath,jsonb,bool target,path,vars,silent
jsonb_path_match_opr	f--t 0 bool jsonb,jsonpath
jsonb_path_match_tz	f--t 2 bool jsonb,jsonpath,jsonb,bool target,path,vars,silent
jsonb_path_query	fs-t 2 jsonb jsonb,jsonpath,jsonb,bool target,path,vars,silent
jsonb_path_query_array	f--t 2 jsonb jsonb,jsonpath,jsonb,bool target,path,vars,silent
jsonb_path_query_array_tz	f--t 2 jsonb jsonb,jsonpath,jsonb,bool target,path,vars,silent
jsonb_path_query_first	f--t 2 jsonb jsonb,jsonpath,jsonb,bool target,path,vars,silent
jsonb_path_query_first_tz	f--t 2 jsonb jsonb,jsonpath,jsonb,bool target,path,vars,silent
jsonb_path_query_tz	fs-t 2 jsonb jsonb,jsonpath,jsonb,bool target,path,vars,silent
jsonb_populate_record	f--- 0 anyelement anyelement,jsonb
jsonb_populate_record_valid	f--- 0 bool anyelement,jsonb
jsonb_populate_recordset	fs-- 0 anyelement anyelement,jsonb
jsonb_pretty	f--t 0 text jsonb
jsonb_send	f--t 0 bytea jsonb
jsonb_set	f--t 1 jsonb jsonb,_text,jsonb,bool jsonb_in,path,replacement,create_if_missing
jsonb_set_lax	f--- 2 jsonb jsonb,_text,jsonb,bool,text jsonb_in,path,replacement,create_if_missing,null_value_treatment
jsonb_strip_nulls	f--t 1 jsonb jsonb,bool target,strip_in_arrays
jsonb_to_record	f--t 0 record jsonb
jsonb_to_recordset	fs-- 0 record jsonb
jsonb_to_tsvector	f--t 0 tsvector jsonb,jsonb;f--t 0 tsvector regconfig,jsonb,jsonb
jsonb_typeof	f--t 0 text jsonb
jsonpath_in	f--t 0 jsonpath cstring
jsonpath_out	f--t 0 cstring jsonpath
jsonpath_send	f--t 0 bytea jsonpath
justify_days	f--t 0 interval interval
justify_hours	f--t 0 interval interval
justify_interval	f--t 0 interval interval
lag	w--t 0 anyelement anyelement;w--t 0 anyelement anyelement,int4;w--t 0 anycompatible anycompatible,int4,anycompatible
language_handler_in	f--- 0 language_handler cstring
language_handler_out	f--t 0 cstring language_handler
last_value	w--t 0 anyelement anyelement
lastval	f--t 0 int8 -
lcm	f--t 0 int4 int4,int4;f--t 0 int8 int8,int8;f--t 0 numeric numeric,numeric
lead	w--t 0 anyelement anyelement;w--t 0 anyelement anyelement,int4;w--t 0 anycompatible anycompatible,int4,anycompatible
left	f--t 0 text text,int4
length	f--t 0 int4 text;f--t 0 int4 bpchar;f--t 0 float8 lseg;f--t 0 float8 path;f--t 0 int4 bytea,name;f--t 0 int4 bit;f--t 0 int4 bytea;f--t 0 int4 tsvector
lgamma	f--t 0 float8 float8
like	f--t 0 bool text,text;f--t 0 bool name,text;f--t 0 bool bytea,bytea
like_escape	f--t 0 text text,text;f--t 0 bytea bytea,bytea
line	f--t 0 line point,point
line_distance	f--t 0 float8 line,line
line_eq	f--t 0 bool line,line
line_horizontal	f--t 0 bool line
line_in	f--t 0 line cstring
line_interpt	f--t 0 point line,line
line_intersect	f--t 0 bool line,line
line_out	f--t 0 cstring line
line_parallel	f--t 0 bool line,line
line_perp	f--t 0 bool line,line
line_send	f--t 0 bytea line
line_vertical	f--t 0 bool line
ln	f--t 0 float8 float8;f--t 0 numeric numeric
lo_close	f--t 0 int4 int4
lo_creat	f--t 0 oid int4
lo_create	f--t 0 oid oid
lo_export	f--t 0 int4 oid,text
lo_from_bytea	f--t 0 oid oid,bytea
lo_get	f--t 0 bytea oid;f--t 0 bytea oid,int8,int4
lo_import	f--t 0 oid text;f--t 0 oid text,oid
lo_lseek	f--t 0 int4 int4,int4,int4
lo_lseek64	f--t 0 int8 int4,int8,int4
lo_open	f--t 0 int4 oid,int4
lo_put	f--t 0 void oid,int8,bytea
lo_tell	f--t 0 int4 int4
lo_tell64	f--t 0 int8 int4
lo_truncate	f--t 0 int4 int4,int4
lo_truncate64	f--t 0 int4 int4,int8
lo_unlink	f--t 0 int4 oid
log	f--t 0 float8 float8;f--t 0 numeric numeric,numeric;f--t 0 numeric numeric
log10	f--t 0 float8 float8;f--t 0 numeric numeric
loread	f--t 0 bytea int4,int4
lower	f--t 0 text text;f--t 0 anyelement anyrange;f--t 0 anyelement anymultirange
lower_inc	f--t 0 bool anyrange;f--t 0 bool anymultirange
lower_inf	f--t 0 bool anyrange;f--t 0 bool anymultirange
lowrite	f--t 0 int4 int4,bytea
lpad	f--t 0 text text,int4,text;f--t 0 text text,int4
lseg	f--t 0 lseg point,point;f--t 0 lseg box
lseg_center	f--t 0 point lseg
lseg_distance	f--t 0 float8 lseg,lseg
lseg_eq	f--t 0 bool lseg,lseg
lseg_ge	f--t 0 bool lseg,lseg
lseg_gt	f--t 0 bool lseg,lseg
lseg_horizontal	f--t 0 bool lseg
lseg_in	f--t 0 lseg cstring
lseg_interpt	f--t 0 point lseg,lseg
lseg_intersect	f--t 0 bool lseg,lseg
lseg_le	f--t 0 bool lseg,lseg
lseg_length	f--t 0 float8 lseg
lseg_lt	f--t 0 bool lseg,lseg
lseg_ne	f--t 0 bool lseg,lseg
lseg_out	f--t 0 cstring lseg
lseg_parallel	f--t 0 bool lseg,lseg
lseg_perp	f--t 0 bool lseg,lseg
lseg_send	f--t 0 bytea lseg
lseg_vertical	f--t 0 bool lseg
ltrim	f--t 0 text text,text;f--t 0 text text;f--t 0 bytea bytea,bytea
macaddr	f--t 0 macaddr macaddr8
macaddr8	f--t 0 macaddr8 macaddr
macaddr8_and	f--t 0 macaddr8 macaddr8,macaddr8
macaddr8_cmp	f--t 0 int4 macaddr8,macaddr8
macaddr8_eq	f--t 0 bool macaddr8,macaddr8
macaddr8_ge	f--t 0 bool macaddr8,macaddr8
macaddr8_gt	f--t 0 bool macaddr8,macaddr8
macaddr8_in	f--t 0 macaddr8 cstring
macaddr8_le	f--t 0 bool macaddr8,macaddr8
macaddr8_lt	f--t 0 bool macaddr8,macaddr8
macaddr8_ne	f--t 0 bool macaddr8,macaddr8
macaddr8_not	f--t 0 macaddr8 macaddr8
macaddr8_or	f--t 0 macaddr8 macaddr8,macaddr8
macaddr8_out	f--t 0 cstring macaddr8
macaddr8_send	f--t 0 bytea macaddr8
macaddr8_set7bit	f--t 0 macaddr8 macaddr8
macaddr_and	f--t 0 macaddr macaddr,macaddr
macaddr_cmp	f--t 0 int4 macaddr,macaddr
macaddr_eq	f--t 0 bool macaddr,macaddr
macaddr_ge	f--t 0 bool macaddr,macaddr
macaddr_gt	f--t 0 bool macaddr,macaddr
macaddr_in	f--t 0 macaddr cstring
macaddr_le	f--t 0 bool macaddr,macaddr
macaddr_lt	f--t 0 bool macaddr,macaddr
macaddr_ne	f--t 0 bool macaddr,macaddr
macaddr_not	f--t 0 macaddr macaddr
macaddr_or	f--t 0 macaddr macaddr,macaddr
macaddr_out	f--t 0 cstring macaddr
macaddr_send	f--t 0 bytea macaddr
make_date	f--t 0 date int4,int4,int4 year,month,day
make_interval	f--t 7 interval int4,int4,int4,int4,int4,int4,float8 years,months,weeks,days,hours,mins,secs
make_time	f--t 0 time int4,int4,float8 hour,min,sec
make_timestamp	f--t 0 timestamp int4,int4,int4,int4,int4,float8 year,month,mday,hour,min,sec
make_timestamptz	f--t 0 timestamptz int4,int4,int4,int4,int4,float8 year,month,mday,hour,min,sec;f--t 0 timestamptz int4,int4,int4,int4,int4,float8,text year,month,mday,hour,min,sec,timezone
makeaclitem	f--t 0 aclitem oid,oid,text,bool
masklen	f--t 0 int4 inet
max	a--- 0 int8 int8;a--- 0 int4 int4;a--- 0 int2 int2;a--- 0 oid oid;a--- 0 float4 float4;a--- 0 float8 float8;a--- 0 date date;a--- 0 time time;a--- 0 timetz timetz;a--- 0 money money;a--- 0 timestamp timestamp;a--- 0 timestamptz timestamptz;a--- 0 interval interval;a--- 0 text text;a--- 0 numeric numeric;a--- 0 anyarray anyarray;a--- 0 record record;a--- 0 bpchar bpchar;a--- 0 tid tid;a--- 0 inet inet;a--- 0 pg_lsn pg_lsn;a--- 0 xid8 xid8;a--- 0 bytea bytea;a--- 0 anyenum anyenum;a--- 0 oid8 oid8
md5	f--t 0 text text;f--t 0 text bytea
min	a--- 0 int8 int8;a--- 0 int4 int4;a--- 0 int2 int2;a--- 0 oid oid;a--- 0 float4 float4;a--- 0 float8 float8;a--- 0 date date;a--- 0 time time;a--- 0 timetz timetz;a--- 0 money money;a--- 0 timestamp timestamp;a--- 0 timestamptz timestamptz;a--- 0 interval interval;a--- 0 text text;a--- 0 numeric numeric;a--- 0 anyarray anyarray;a--- 0 record record;a--- 0 bpchar bpchar;a--- 0 tid tid;a--- 0 inet inet;a--- 0 pg_lsn pg_lsn;a--- 0 xid8 xid8;a--- 0 bytea bytea;a--- 0 anyenum anyenum;a--- 0 oid8 oid8
min_scale	f--t 0 int4 numeric
mod	f--t 0 int2 int2,int2;f--t 0 int4 int4,int4;f--t 0 int8 int8,int8;f--t 0 numeric numeric,numeric
mode	o--- 0 anyelement anyelement
money	f--t 0 money numeric;f--t 0 money int4;f--t 0 money int8
mul_d_interval	f--t 0 interval float8,interval
multirange	f--t 0 anymultirange anyrange
multirange_adjacent_multirange	f--t 0 bool anymultirange,anymultirange
multirange_adjacent_range	f--t 0 bool anymultirange,anyrange
multirange_after_multirange	f--t 0 bool anymultirange,anymultirange
multirange_after_range	f--t 0 bool anymultirange,anyrange
multirange_before_multirange	f--t 0 bool anymultirange,anymultirange
multirange_before_range	f--t 0 bool anymultirange,anyrange
multirange_cmp	f--t 0 int4 anymultirange,anymultirange
multirange_contained_by_multirange	f--t 0 bool anymultirange,anymultirange
multirange_contained_by_range	f--t 0 bool anymultirange,anyrange
multirange_contains_elem	f--t 0 bool anymultirange,anyelement
multirange_contains_multirange	f--t 0 bool anymultirange,anymultirange
multirange_contains_range	f--t 0 bool anymultirange,anyrange
multirange_eq	f--t 0 bool anymultirange,anymultirange
multirange_ge	f--t 0 bool anymultirange,anymultirange
multirange_gt	f--t 0 bool anymultirange,anymultirange
multirange_in	f--t 0 anymultirange cstring,oid,int4
multirange_intersect	f--t 0 anymultirange anymultirange,anymultirange
multirange_intersect_agg_transfn	f--t 0 anymultirange anymultirange,anymultirange
multirange_le	f--t 0 bool anymultirange,anymultirange
multirange_lt	f--t 0 bool anymultirange,anymultirange
multirange_minus	f--t 0 anymultirange anymultirange,anymultirange
multirange_minus_multi	fs-t 0 anymultirange anymultirange,anymultirange
multirange_ne	f--t 0 bool anymultirange,anymultirange
multirange_out	f--t 0 cstring anymultirange
multirange_overlaps_multirange	f--t 0 bool anymultirange,anymultirange
multirange_overlaps_range	f--t 0 bool anymultirange,anyrange
multirange_overleft_multirange	f--t 0 bool anymultirange,anymultirange
multirange_overleft_range	f--t 0 bool anymultirange,anyrange
multirange_overright_multirange	f--t 0 bool anymultirange,anymultirange
multirange_overright_range	f--t 0 bool anymultirange,anyrange
multirange_send	f--t 0 bytea anymultirange
multirange_union	f--t 0 anymultirange anymultirange,anymultirange
mxid_age	f--t 0 int4 xid
name	f--t 0 name text;f--t 0 name bpchar;f--t 0 name varchar
nameconcatoid	f--t 0 name name,oid
nameeq	f--t 0 bool name,name
nameeqtext	f--t 0 bool name,text
namege	f--t 0 bool name,name
namegetext	f--t 0 bool name,text
namegt	f--t 0 bool name,name
namegttext	f--t 0 bool name,text
nameiclike	f--t 0 bool name,text
nameicnlike	f--t 0 bool name,text
nameicregexeq	f--t 0 bool name,text
nameicregexne	f--t 0 bool name,text
namein	f--t 0 name cstring
namele	f--t 0 bool name,name
nameletext	f--t 0 bool name,text
namelike	f--t 0 bool name,text
namelt	f--t 0 bool name,name
namelttext	f--t 0 bool name,text
namene	f--t 0 bool name,name
namenetext	f--t 0 bool name,text
namenlike	f--t 0 bool name,text
nameout	f--t 0 cstring name
nameregexeq	f--t 0 bool name,text
nameregexne	f--t 0 bool name,text
namesend	f--t 0 bytea name
netmask	f--t 0 inet inet
network	f--t 0 cidr inet
network_cmp	f--t 0 int4 inet,inet
network_eq	f--t 0 bool inet,inet
network_ge	f--t 0 bool inet,inet
network_gt	f--t 0 bool inet,inet
network_larger	f--t 0 inet inet,inet
network_le	f--t 0 bool inet,inet
network_lt	f--t 0 bool inet,inet
network_ne	f--t 0 bool inet,inet
network_overlap	f--t 0 bool inet,inet
network_smaller	f--t 0 inet inet,inet
network_sub	f--t 0 bool inet,inet
network_subeq	f--t 0 bool inet,inet
network_sup	f--t 0 bool inet,inet
network_supeq	f--t 0 bool inet,inet
nextval	f--t 0 int8 regclass
normalize	f--t 1 text text,text
notlike	f--t 0 bool text,text;f--t 0 bool name,text;f--t 0 bool bytea,bytea
now	f--t 0 timestamptz -
npoints	f--t 0 int4 path;f--t 0 int4 polygon
nth_value	w--t 0 anyelement anyelement,int4
ntile	w--t 0 int4 int4
num_nonnulls	f-v- 0 int4 any
num_nulls	f-v- 0 int4 any
numeric	f--t 0 numeric money;f--t 0 numeric numeric,int4;f--t 0 numeric int4;f--t 0 numeric float4;f--t 0 numeric float8;f--t 0 numeric int8;f--t 0 numeric int2;f--t 0 numeric jsonb
numeric_abs	f--t 0 numeric numeric
numeric_add	f--t 0 numeric numeric,numeric
numeric_cmp	f--t 0 int4 numeric,numeric
numeric_div	f--t 0 numeric numeric,numeric
numeric_div_trunc	f--t 0 numeric numeric,numeric
numeric_eq	f--t 0 bool numeric,numeric
numeric_exp	f--t 0 numeric numeric
numeric_ge	f--t 0 bool numeric,numeric
numeric_gt	f--t 0 bool numeric,numeric
numeric_in	f--t 0 numeric cstring,oid,int4
numeric_inc	f--t 0 numeric numeric
numeric_larger	f--t 0 numeric numeric,numeric
numeric_le	f--t 0 bool numeric,numeric
numeric_ln	f--t 0 numeric numeric
numeric_log	f--t 0 numeric numeric,numeric
numeric_lt	f--t 0 bool numeric,numeric
numeric_mod	f--t 0 numeric numeric,numeric
numeric_mul	f--t 0 numeric numeric,numeric
numeric_ne	f--t 0 bool numeric,numeric
numeric_out	f--t 0 cstring numeric
numeric_pl_pg_lsn	f--t 0 pg_lsn numeric,pg_lsn
numeric_power	f--t 0 numeric numeric,numeric
numeric_send	f--t 0 bytea numeric
numeric_smaller	f--t 0 numeric numeric,numeric
numeric_sqrt	f--t 0 numeric numeric
numeric_sub	f--t 0 numeric numeric,numeric
numeric_uminus	f--t 0 numeric numeric
numeric_uplus	f--t 0 numeric numeric
numerictypmodin	f--t 0 int4 _cstring
numerictypmodout	f--t 0 cstring int4
nummultirange	f--t 0 nummultirange -;f--t 0 nummultirange numrange;f-vt 0 nummultirange _numrange
numnode	f--t 0 int4 tsquery
numrange	f--- 0 numrange numeric,numeric;f--- 0 numrange numeric,numeric,text
numrange_subdiff	f--t 0 float8 numeric,numeric
obj_description	f--t 0 text oid,name;f--t 0 text oid
octet_length	f--t 0 int4 bytea;f--t 0 int4 text;f--t 0 int4 bpchar;f--t 0 int4 bit
oid	f--t 0 oid int8
oid8	f--t 0 oid8 oid
oid8eq	f--t 0 bool oid8,oid8
oid8ge	f--t 0 bool oid8,oid8
oid8gt	f--t 0 bool oid8,oid8
oid8in	f--t 0 oid8 cstring
oid8larger	f--t 0 oid8 oid8,oid8
oid8le	f--t 0 bool oid8,oid8
oid8lt	f--t 0 bool oid8,oid8
oid8ne	f--t 0 bool oid8,oid8
oid8out	f--t 0 cstring oid8
oid8send	f--t 0 bytea oid8
oid8smaller	f--t 0 oid8 oid8,oid8
oideq	f--t 0 bool oid,oid
oidge	f--t 0 bool oid,oid
oidgt	f--t 0 bool oid,oid
oidin	f--t 0 oid cstring
oidlarger	f--t 0 oid oid,oid
oidle	f--t 0 bool oid,oid
oidlt	f--t 0 bool oid,oid
oidne	f--t 0 bool oid,oid
oidout	f--t 0 cstring oid
oidsend	f--t 0 bytea oid
oidsmaller	f--t 0 oid oid,oid
oidvectoreq	f--t 0 bool oidvector,oidvector
oidvectorge	f--t 0 bool oidvector,oidvector
oidvectorgt	f--t 0 bool oidvector,oidvector
oidvectorin	f--t 0 oidvector cstring
oidvectorle	f--t 0 bool oidvector,oidvector
oidvectorlt	f--t 0 bool oidvector,oidvector
oidvectorne	f--t 0 bool oidvector,oidvector
oidvectorout	f--t 0 cstring oidvector
oidvectorsend	f--t 0 bytea oidvector
oidvectortypes	f--t 0 text oidvector
on_pb	f--t 0 bool point,box
on_pl	f--t 0 bool point,line
on_ppath	f--t 0 bool point,path
on_ps	f--t 0 bool point,lseg
on_sb	f--t 0 bool lseg,box
on_sl	f--t 0 bool lseg,line
overlaps	f--- 0 bool timetz,timetz,timetz,timetz;f--- 0 bool timestamptz,timestamptz,timestamptz,timestamptz;f--- 0 bool timestamptz,interval,timestamptz,interval;f--- 0 bool timestamptz,timestamptz,timestamptz,interval;f--- 0 bool timestamptz,interval,timestamptz,timestamptz;f--- 0 bool time,time,time,time;f--- 0 bool time,interval,time,interval;f--- 0 bool time,time,time,interval;f--- 0 bool time,interval,time,time;f--- 0 bool timestamp,timestamp,timestamp,timestamp;f--- 0 bool timestamp,interval,timestamp,interval;f--- 0 bool timestamp,timestamp,timestamp,interval;f--- 0 bool timestamp,interval,timestamp,timestamp
overlay	f--t 0 bytea bytea,bytea,int4,int4;f--t 0 bytea bytea,bytea,int4;f--t 0 text text,text,int4,int4;f--t 0 text text,text,int4;f--t 0 bit bit,bit,int4,int4;f--t 0 bit bit,bit,int4
parse_ident	f--t 1 _text text,bool str,strict
path	f--t 0 path polygon
path_add	f--t 0 path path,path
path_add_pt	f--t 0 path path,point
path_contain_pt	f--t 0 bool path,point
path_distance	f--t 0 float8 path,path
path_div_pt	f--t 0 path path,point
path_in	f--t 0 path cstring
path_inter	f--t 0 bool path,path
path_length	f--t 0 float8 path
path_mul_pt	f--t 0 path path,point
path_n_eq	f--t 0 bool path,path
path_n_ge	f--t 0 bool path,path
path_n_gt	f--t 0 bool path,path
path_n_le	f--t 0 bool path,path
path_n_lt	f--t 0 bool path,path
path_npoints	f--t 0 int4 path
path_out	f--t 0 cstring path
path_send	f--t 0 bytea path
path_sub_pt	f--t 0 path path,point
pclose	f--t 0 path path
percent_rank	w--- 0 float8 -;h-v- 0 float8 any
percentile_cont	o--- 0 float8 float8,float8;o--- 0 interval float8,interval;o--- 0 _float8 _float8,float8;o--- 0 _interval _float8,interval
percentile_disc	o--- 0 anyelement float8,anyelement;o--- 0 anyarray _float8,anyelement
pg_advisory_lock	f--t 0 void int8;f--t 0 void int4,int4
pg_advisory_lock_shared	f--t 0 void int8;f--t 0 void int4,int4
pg_advisory_unlock	f--t 0 bool int8;f--t 0 bool int4,int4
pg_advisory_unlock_all	f--t 0 void -
pg_advisory_unlock_shared	f--t 0 bool int8;f--t 0 bool int4,int4
pg_advisory_xact_lock	f--t 0 void int8;f--t 0 void int4,int4
pg_advisory_xact_lock_shared	f--t 0 void int8;f--t 0 void int4,int4
pg_available_extension_versions	fs-t 0 record - - name:name,version:text,superuser:bool,trusted:bool,relocatable:bool,schema:name,requires:_name,location:text,comment:text
pg_available_extensions	fs-t 0 record - - name:name,default_version:text,location:text,comment:text
pg_available_wal_summaries	fs-t 0 record - - tli:int8,start_lsn:pg_lsn,end_lsn:pg_lsn
pg_backend_pid	f--t 0 int4 -
pg_backup_start	f--t 1 pg_lsn text,bool label,fast
pg_backup_stop	f--t 1 record bool wait_for_archive lsn:pg_lsn,labelfile:text,spcmapfile:text
pg_basetype	f--t 0 regtype regtype
pg_blocking_pids	f--t 0 _int4 int4
pg_cancel_backend	f--t 0 bool int4
pg_char_to_encoding	f--t 0 int4 name
pg_clear_attribute_stats	f--- 0 void text,text,text,bool schemaname,relname,attname,inherited
pg_clear_extended_stats	f--- 0 void text,text,text,text,bool schemaname,relname,statistics_schemaname,statistics_name,inherited
pg_clear_relation_stats	f--- 0 void text,text schemaname,relname
pg_client_encoding	f--t 0 name -
pg_collation_actual_version	f--t 0 text oid
pg_collation_for	f--- 0 text any
pg_collation_is_visible	f--t 0 bool oid
pg_column_compression	f--t 0 text any
pg_column_is_updatable	f--t 0 bool regclass,int2,bool
pg_column_size	f--t 0 int4 any
pg_column_toast_chunk_id	f--t 0 oid any
pg_conf_load_time	f--t 0 timestamptz -
pg_config	fs-t 0 record - - name:text,setting:text
pg_control_checkpoint	f--t 0 record - - checkpoint_lsn:pg_lsn,redo_lsn:pg_lsn,redo_wal_file:text,timeline_id:int4,prev_timeline_id:int4,full_page_writes:bool,logical_decoding:bool,next_xid:text,next_oid:oid,next_multixact_id:xid,next_multi_offset:int8,oldest_xid:xid,oldest_xid_dbid:oid,oldest_active_xid:xid,oldest_multi_xid:xid,oldest_multi_dbid:oid,oldest_commit_ts_xid:xid,newest_commit_ts_xid:xid,checkpoint_time:timestamptz
pg_control_init	f--t 0 record - - max_data_alignment:int4,database_block_size:int4,blocks_per_segment:int4,wal_block_size:int4,bytes_per_wal_segment:int4,max_identifier_length:int4,max_index_columns:int4,max_toast_chunk_size:int4,large_object_chunk_size:int4,float8_pass_by_value:bool,data_page_checksum_version:int4,default_char_signedness:bool
pg_control_recovery	f--t 0 record - - min_recovery_end_lsn:pg_lsn,min_recovery_end_timeline:int4,backup_start_lsn:pg_lsn,backup_end_lsn:pg_lsn,end_of_backup_record_required:bool
pg_control_system	f--t 0 record - - pg_control_version:int4,catalog_version_no:int4,system_identifier:int8,pg_control_last_modified:timestamptz
pg_conversion_is_visible	f--t 0 bool oid
pg_copy_logical_replication_slot	f--t 0 record name,name,bool,name src_slot_name,dst_slot_name,temporary,plugin slot_name:name,lsn:pg_lsn;f--t 0 record name,name,bool src_slot_name,dst_slot_name,temporary slot_name:name,lsn:pg_lsn;f--t 0 record name,name src_slot_name,dst_slot_name slot_name:name,lsn:pg_lsn
pg_copy_physical_replication_slot	f--t 0 record name,name,bool src_slot_name,dst_slot_name,temporary slot_name:name,lsn:pg_lsn;f--t 0 record name,name src_slot_name,dst_slot_name slot_name:name,lsn:pg_lsn
pg_create_logical_replication_slot	f--t 3 record name,name,bool,bool,bool slot_name,plugin,temporary,twophase,failover slot_name:name,lsn:pg_lsn
pg_create_physical_replication_slot	f--t 2 record name,bool,bool slot_name,immediately_reserve,temporary slot_name:name,lsn:pg_lsn
pg_create_restore_point	f--t 0 pg_lsn text
pg_current_logfile	f--- 0 text -;f--- 0 text text
pg_current_snapshot	f--t 0 pg_snapshot -
pg_current_wal_flush_lsn	f--t 0 pg_lsn -
pg_current_wal_insert_lsn	f--t 0 pg_lsn -
pg_current_wal_lsn	f--t 0 pg_lsn -
pg_current_xact_id	f--t 0 xid8 -
pg_current_xact_id_if_assigned	f--t 0 xid8 -
pg_cursor	fs-t 0 record - - name:text,statement:text,is_holdable:bool,is_binary:bool,is_scrollable:bool,creation_time:timestamptz
pg_database_collation_actual_version	f--t 0 text oid
pg_database_size	f--t 0 int8 oid;f--t 0 int8 name
pg_ddl_command_in	f--t 0 pg_ddl_command cstring
pg_ddl_command_out	f--t 0 cstring pg_ddl_command
pg_ddl_command_send	f--t 0 bytea pg_ddl_command
pg_dependencies_in	f--t 0 pg_dependencies cstring
pg_dependencies_out	f--t 0 cstring pg_dependencies
pg_dependencies_send	f--t 0 bytea pg_dependencies
pg_describe_object	f--t 0 text oid,oid,int4
pg_drop_replication_slot	f--t 0 void name
pg_encoding_max_length	f--t 0 int4 int4
pg_encoding_to_char	f--t 0 name int4
pg_event_trigger_ddl_commands	fs-t 0 record - - classid:oid,objid:oid,objsubid:int4,command_tag:text,object_type:text,schema_name:text,object_identity:text,in_extension:bool,command:pg_ddl_command
pg_event_trigger_dropped_objects	fs-t 0 record - - classid:oid,objid:oid,objsubid:int4,original:bool,normal:bool,is_temporary:bool,object_type:text,schema_name:text,object_name:text,object_identity:text,address_names:_text,address_args:_text
pg_event_trigger_table_rewrite_oid	f--t 0 oid - - oid:oid
pg_event_trigger_table_rewrite_reason	f--t 0 int4 -
pg_export_snapshot	f--t 0 text -
pg_extension_config_dump	f--t 0 void regclass,text
pg_extension_update_paths	fs-t 0 record name name source:text,target:text,path:text
pg_filenode_relation	f--t 0 regclass oid,oid
pg_function_is_visible	f--t 0 bool oid
pg_get_acl	f--t 0 _aclitem oid,oid,int4 classid,objid,objsubid
pg_get_aios	fs-t 0 record - - pid:int4,io_id:int4,io_generation:int8,state:text,operation:text,off:int8,length:int8,target:text,handle_data_len:int2,raw_result:int4,result:text,target_desc:text,f_sync:bool,f_localmem:bool,f_buffered:bool
pg_get_backend_memory_contexts	fs-t 0 record - - name:text,ident:text,type:text,level:int4,path:_int4,total_bytes:int8,total_nblocks:int8,free_bytes:int8,free_chunks:int8,used_bytes:int8
pg_get_catalog_foreign_keys	fs-t 0 record - - fktable:regclass,fkcols:_text,pktable:regclass,pkcols:_text,is_array:bool,is_opt:bool
pg_get_constraintdef	f--t 0 text oid;f--t 0 text oid,bool
pg_get_dsm_registry_allocations	fs-t 0 record - - name:text,type:text,size:int8
pg_get_expr	f--t 0 text pg_node_tree,oid;f--t 0 text pg_node_tree,oid,bool
pg_get_function_arg_default	f--t 0 text oid,int4
pg_get_function_arguments	f--t 0 text oid
pg_get_function_identity_arguments	f--t 0 text oid
pg_get_function_result	f--t 0 text oid
pg_get_function_sqlbody	f--t 0 text oid
pg_get_functiondef	f--t 0 text oid
pg_get_indexdef	f--t 0 text oid;f--t 0 text oid,int4,bool
pg_get_keywords	fs-t 0 record - - word:text,catcode:char,barelabel:bool,catdesc:text,baredesc:text
pg_get_loaded_modules	fs-t 0 record - - module_name:text,version:text,file_name:text
pg_get_multixact_members	fs-t 0 record xid multixid xid:xid,mode:text
pg_get_multixact_stats	f--t 0 record - - num_mxids:int8,num_members:int8,members_size:int8,oldest_multixact:xid
pg_get_object_address	f--t 0 record text,_text,_text type,object_names,object_args classid:oid,objid:oid,objsubid:int4
pg_get_partition_constraintdef	f--t 0 text oid
pg_get_partkeydef	f--t 0 text oid
pg_get_publication_sequences	fs-t 0 oid text pubname relid:oid
pg_get_publication_tables	fsvt 0 record _text pubnames pubid:oid,relid:oid,attrs:int2vector,qual:pg_node_tree;fs-t 0 record _text,oid pubnames,target_relid pubid:oid,relid:oid,attrs:int2vector,qual:pg_node_tree
pg_get_replica_identity_index	f--t 0 regclass regclass
pg_get_replication_slots	fs-- 0 record - - slot_name:name,plugin:name,slot_type:text,datoid:oid,temporary:bool,active:bool,active_pid:int4,xmin:xid,catalog_xmin:xid,restart_lsn:pg_lsn,confirmed_flush_lsn:pg_lsn,wal_status:text,safe_wal_size:int8,two_phase:bool,two_phase_at:pg_lsn,inactive_since:timestamptz,conflicting:bool,invalidation_reason:text,failover:bool,synced:bool,slotsync_skip_reason:text
pg_get_ruledef	f--t 0 text oid;f--t 0 text oid,bool
pg_get_sequence_data	f--t 0 record regclass sequence_oid last_value:int8,is_called:bool,page_lsn:pg_lsn
pg_get_serial_sequence	f--t 0 text text,text
pg_get_shmem_allocations	fs-t 0 record - - name:text,off:int8,size:int8,allocated_size:int8
pg_get_shmem_allocations_numa	fs-t 0 record - - name:text,numa_node:int4,size:int8
pg_get_statisticsobjdef	f--t 0 text oid
pg_get_statisticsobjdef_columns	f--t 0 text oid
pg_get_statisticsobjdef_expressions	f--t 0 _text oid
pg_get_triggerdef	f--t 0 text oid;f--t 0 text oid,bool
pg_get_userbyid	f--t 0 name oid
pg_get_viewdef	f--t 0 text text;f--t 0 text oid;f--t 0 text text,bool;f--t 0 text oid,bool;f--t 0 text oid,int4
pg_get_wait_events	fs-t 0 record - - type:text,name:text,description:text
pg_get_wal_replay_pause_state	f--t 0 text -
pg_get_wal_resource_managers	fs-t 0 record - - rm_id:int4,rm_name:text,rm_builtin:bool
pg_get_wal_summarizer_state	f--t 0 record - - summarized_tli:int8,summarized_lsn:pg_lsn,pending_lsn:pg_lsn,summarizer_pid:int4
pg_has_role	f--t 0 bool name,name,text;f--t 0 bool name,oid,text;f--t 0 bool oid,name,text;f--t 0 bool oid,oid,text;f--t 0 bool name,text;f--t 0 bool oid,text
pg_hba_file_rules	fs-t 0 record - - rule_number:int4,file_name:text,line_number:int4,type:text,database:_text,user_name:_text,address:text,netmask:text,auth_method:text,options:_text,error:text
pg_ident_file_mappings	fs-t 0 record - - map_number:int4,file_name:text,line_number:int4,map_name:text,sys_name:text,pg_username:text,error:text
pg_identify_object	f--t 0 record oid,oid,int4 classid,objid,objsubid type:text,schema:text,name:text,identity:text
pg_identify_object_as_address	f--t 0 record oid,oid,int4 classid,objid,objsubid type:text,object_names:_text,object_args:_text
pg_import_system_collations	f--t 0 int4 regnamespace
pg_index_column_has_property	f--t 0 bool regclass,int4,text
pg_index_has_property	f--t 0 bool regclass,text
pg_indexam_has_property	f--t 0 bool oid,text
pg_indexam_progress_phasename	f--t 0 text oid,int8
pg_indexes_size	f--t 0 int8 regclass
pg_input_error_info	f--t 0 record text,text value,type_name message:text,detail:text,hint:text,sql_error_code:text
pg_input_is_valid	f--t 0 bool text,text
pg_is_in_recovery	f--t 0 bool -
pg_is_other_temp_schema	f--t 0 bool oid
pg_is_wal_replay_paused	f--t 0 bool -
pg_isolation_test_session_is_blocked	f--t 0 bool int4,_int4
pg_jit_available	f--t 0 bool -
pg_last_committed_xact	f--t 0 record - - xid:xid,timestamp:timestamptz,roident:oid
pg_last_wal_receive_lsn	f--t 0 pg_lsn -
pg_last_wal_replay_lsn	f--t 0 pg_lsn -
pg_last_xact_replay_timestamp	f--t 0 timestamptz -
pg_listening_channels	fs-t 0 text -
pg_lock_status	fs-t 0 record - - locktype:text,database:oid,relation:oid,page:int4,tuple:int2,virtualxid:text,transactionid:xid,classid:oid,objid:oid,objsubid:int2,virtualtransaction:text,pid:int4,mode:text,granted:bool,fastpath:bool,waitstart:timestamptz
pg_log_backend_memory_contexts	f--t 0 bool int4
pg_log_standby_snapshot	f--t 0 pg_lsn -
pg_logical_emit_message	f--t 1 pg_lsn bool,text,text,bool transactional,prefix,message,flush;f--t 1 pg_lsn bool,text,bytea,bool transactional,prefix,message,flush
pg_logical_slot_get_binary_changes	fsv- 1 record name,pg_lsn,int4,_text slot_name,upto_lsn,upto_nchanges,options lsn:pg_lsn,xid:xid,data:bytea
pg_logical_slot_get_changes	fsv- 1 record name,pg_lsn,int4,_text slot_name,upto_lsn,upto_nchanges,options lsn:pg_lsn,xid:xid,data:text
pg_logical_slot_peek_binary_changes	fsv- 1 record name,pg_lsn,int4,_text slot_name,upto_lsn,upto_nchanges,options lsn:pg_lsn,xid:xid,data:bytea
pg_logical_slot_peek_changes	fsv- 1 record name,pg_lsn,int4,_text slot_name,upto_lsn,upto_nchanges,options lsn:pg_lsn,xid:xid,data:text
pg_ls_archive_statusdir	fs-t 0 record - - name:text,size:int8,modification:timestamptz
pg_ls_dir	fs-t 0 text text;fs-t 0 text text,bool,bool
pg_ls_logdir	fs-t 0 record - - name:text,size:int8,modification:timestamptz
pg_ls_logicalmapdir	fs-t 0 record - - name:text,size:int8,modification:timestamptz
pg_ls_logicalsnapdir	fs-t 0 record - - name:text,size:int8,modification:timestamptz
pg_ls_replslotdir	fs-t 0 record text slot_name name:text,size:int8,modification:timestamptz
pg_ls_summariesdir	fs-t 0 record - - name:text,size:int8,modification:timestamptz
pg_ls_tmpdir	fs-t 0 record - - name:text,size:int8,modification:timestamptz;fs-t 0 record oid tablespace name:text,size:int8,modification:timestamptz
pg_ls_waldir	fs-t 0 record - - name:text,size:int8,modification:timestamptz
pg_lsn	f--t 0 pg_lsn numeric
pg_lsn_cmp	f--t 0 int4 pg_lsn,pg_lsn
pg_lsn_eq	f--t 0 bool pg_lsn,pg_lsn
pg_lsn_ge	f--t 0 bool pg_lsn,pg_lsn
pg_lsn_gt	f--t 0 bool pg_lsn,pg_lsn
pg_lsn_hash	f--t 0 int4 pg_lsn
pg_lsn_hash_extended	f--t 0 int8 pg_lsn,int8
pg_lsn_in	f--t 0 pg_lsn cstring
pg_lsn_larger	f--t 0 pg_lsn pg_lsn,pg_lsn
pg_lsn_le	f--t 0 bool pg_lsn,pg_lsn
pg_lsn_lt	f--t 0 bool pg_lsn,pg_lsn
pg_lsn_mi	f--t 0 numeric pg_lsn,pg_lsn
pg_lsn_mii	f--t 0 pg_lsn pg_lsn,numeric
pg_lsn_ne	f--t 0 bool pg_lsn,pg_lsn
pg_lsn_out	f--t 0 cstring pg_lsn
pg_lsn_pli	f--t 0 pg_lsn pg_lsn,numeric
pg_lsn_send	f--t 0 bytea pg_lsn
pg_lsn_smaller	f--t 0 pg_lsn pg_lsn,pg_lsn
pg_mcv_list_in	f--t 0 pg_mcv_list cstring
pg_mcv_list_items	fs-t 0 record pg_mcv_list mcv_list index:int4,values:_text,nulls:_bool,frequency:float8,base_frequency:float8
pg_mcv_list_out	f--t 0 cstring pg_mcv_list
pg_mcv_list_send	f--t 0 bytea pg_mcv_list
pg_my_temp_schema	f--t 0 oid -
pg_ndistinct_in	f--t 0 pg_ndistinct cstring
pg_ndistinct_out	f--t 0 cstring pg_ndistinct
pg_ndistinct_send	f--t 0 bytea pg_ndistinct
pg_nextoid	f--t 0 oid regclass,name,regclass
pg_node_tree_in	f--t 0 pg_node_tree cstring
pg_node_tree_out	f--t 0 cstring pg_node_tree
pg_node_tree_send	f--t 0 bytea pg_node_tree
pg_notification_queue_usage	f--t 0 float8 -
pg_notify	f--- 0 void text,text
pg_numa_available	f--t 0 bool -
pg_opclass_is_visible	f--t 0 bool oid
pg_operator_is_visible	f--t 0 bool oid
pg_opfamily_is_visible	f--t 0 bool oid
pg_options_to_table	fs-t 0 record _text options_array option_name:text,option_value:text
pg_partition_ancestors	fs-t 0 regclass regclass partitionid relid:regclass
pg_partition_root	f--t 0 regclass regclass
pg_partition_tree	fs-t 0 record regclass rootrelid relid:regclass,parentrelid:regclass,isleaf:bool,level:int4
pg_postmaster_start_time	f--t 0 timestamptz -
pg_prepared_statement	fs-t 0 record - - name:text,statement:text,prepare_time:timestamptz,parameter_types:_regtype,result_types:_regtype,from_sql:bool,generic_plans:int8,custom_plans:int8
pg_prepared_xact	fs-t 0 record - - transaction:xid,gid:text,prepared:timestamptz,ownerid:oid,dbid:oid
pg_promote	f--t 2 bool bool,int4 wait,wait_seconds
pg_read_binary_file	f--t 0 bytea text,int8,int8;f--t 0 bytea text,int8,int8,bool;f--t 0 bytea text;f--t 0 bytea text,bool
pg_read_file	f--t 0 text text,int8,int8;f--t 0 text text,int8,int8,bool;f--t 0 text text;f--t 0 text text,bool
pg_relation_filenode	f--t 0 oid regclass
pg_relation_filepath	f--t 0 text regclass
pg_relation_is_publishable	f--t 0 bool regclass
pg_relation_is_updatable	f--t 0 int4 regclass,bool
pg_relation_size	f--t 0 int8 regclass;f--t 0 int8 regclass,text
pg_reload_conf	f--t 0 bool -
pg_replication_origin_advance	f--t 0 void text,pg_lsn
pg_replication_origin_create	f--t 0 oid text
pg_replication_origin_drop	f--t 0 void text
pg_replication_origin_oid	f--t 0 oid text
pg_replication_origin_progress	f--t 0 pg_lsn text,bool
pg_replication_origin_session_is_setup	f--t 0 bool -
pg_replication_origin_session_progress	f--t 0 pg_lsn bool
pg_replication_origin_session_reset	f--t 0 void -
pg_replication_origin_session_setup	f--t 1 void text,int4 node_name,pid
pg_replication_origin_xact_reset	f--t 0 void -
pg_replication_origin_xact_setup	f--t 0 void pg_lsn,timestamptz
pg_replication_slot_advance	f--t 0 record name,pg_lsn slot_name,upto_lsn slot_name:name,end_lsn:pg_lsn
pg_restore_attribute_stats	f-v- 0 bool any kwargs
pg_restore_extended_stats	f-v- 0 bool any kwargs
pg_restore_relation_stats	f-v- 0 bool any kwargs
pg_rotate_logfile	f--t 0 bool -
pg_safe_snapshot_blocking_pids	f--t 0 _int4 int4
pg_sequence_last_value	f--t 0 int8 regclass
pg_sequence_parameters	f--t 0 record oid sequence_oid start_value:int8,minimum_value:int8,maximum_value:int8,increment:int8,cycle_option:bool,cache_size:int8,data_type:oid
pg_settings_get_flags	f--t 0 _text text
pg_show_all_file_settings	fs-t 0 record - - sourcefile:text,sourceline:int4,seqno:int4,name:text,setting:text,applied:bool,error:text
pg_show_all_settings	fs-t 0 record - - name:text,setting:text,unit:text,category:text,short_desc:text,extra_desc:text,context:text,vartype:text,source:text,min_val:text,max_val:text,enumvals:_text,boot_val:text,reset_val:text,sourcefile:text,sourceline:int4,pending_restart:bool
pg_show_replication_origin_status	fs-- 0 record - - local_id:oid,external_id:text,remote_lsn:pg_lsn,local_lsn:pg_lsn
pg_size_bytes	f--t 0 int8 text
pg_size_pretty	f--t 0 text int8;f--t 0 text numeric
pg_sleep	f--t 0 void float8
pg_sleep_for	f--t 0 void interval
pg_sleep_until	f--t 0 void timestamptz
pg_snapshot_in	f--t 0 pg_snapshot cstring
pg_snapshot_out	f--t 0 cstring pg_snapshot
pg_snapshot_send	f--t 0 bytea pg_snapshot
pg_snapshot_xip	fs-t 0 xid8 pg_snapshot
pg_snapshot_xmax	f--t 0 xid8 pg_snapshot
pg_snapshot_xmin	f--t 0 xid8 pg_snapshot
pg_split_walfile_name	f--t 0 record text file_name segment_number:numeric,timeline_id:int8
pg_stat_clear_snapshot	f--- 0 void -
pg_stat_file	f--t 0 record text filename size:int8,access:timestamptz,modification:timestamptz,change:timestamptz,creation:timestamptz,isdir:bool;f--t 0 record text,bool filename,missing_ok size:int8,access:timestamptz,modification:timestamptz,change:timestamptz,creation:timestamptz,isdir:bool
pg_stat_force_next_flush	f--- 0 void -
pg_stat_get_activity	fs-- 0 record int4 pid datid:oid,pid:int4,usesysid:oid,application_name:text,state:text,query:text,wait_event_type:text,wait_event:text,xact_start:timestamptz,query_start:timestamptz,backend_start:timestamptz,state_change:timestamptz,client_addr:inet,client_hostname:text,client_port:int4,backend_xid:xid,backend_xmin:xid,backend_type:text,ssl:bool,sslversion:text,sslcipher:text,sslbits:int4,ssl_client_dn:text,ssl_client_serial:numeric,ssl_issuer_dn:text,gss_auth:bool,gss_princ:text,gss_enc:bool,gss_delegation:bool,leader_pid:int4,query_id:int8
pg_stat_get_analyze_count	f--t 0 int8 oid
pg_stat_get_archiver	f--- 0 record - - archived_count:int8,last_archived_wal:text,last_archived_time:timestamptz,failed_count:int8,last_failed_wal:text,last_failed_time:timestamptz,stats_reset:timestamptz
pg_stat_get_autoanalyze_count	f--t 0 int8 oid
pg_stat_get_autovacuum_count	f--t 0 int8 oid
pg_stat_get_autovacuum_scores	fs-t 0 record - - oid:oid,score:float8,xid_score:float8,mxid_score:float8,vacuum_score:float8,vacuum_insert_score:float8,analyze_score:float8,do_vacuum:bool,do_analyze:bool,for_wraparound:bool
pg_stat_get_backend_activity	f--t 0 text int4
pg_stat_get_backend_activity_start	f--t 0 timestamptz int4
pg_stat_get_backend_client_addr	f--t 0 inet int4
pg_stat_get_backend_client_port	f--t 0 int4 int4
pg_stat_get_backend_dbid	f--t 0 oid int4
pg_stat_get_backend_idset	fs-t 0 int4 -
pg_stat_get_backend_io	fs-t 0 record int4 backend_pid backend_type:text,object:text,context:text,reads:int8,read_bytes:numeric,read_time:float8,writes:int8,write_bytes:numeric,write_time:float8,writebacks:int8,writeback_time:float8,extends:int8,extend_bytes:numeric,extend_time:float8,hits:int8,evictions:int8,reuses:int8,fsyncs:int8,fsync_time:float8,stats_reset:timestamptz
pg_stat_get_backend_pid	f--t 0 int4 int4
pg_stat_get_backend_start	f--t 0 timestamptz int4
pg_stat_get_backend_subxact	f--t 0 record int4 bid subxact_count:int4,subxact_overflowed:bool
pg_stat_get_backend_userid	f--t 0 oid int4
pg_stat_get_backend_wait_event	f--t 0 text int4
pg_stat_get_backend_wait_event_type	f--t 0 text int4
pg_stat_get_backend_wal	f--t 0 record int4 backend_pid wal_records:int8,wal_fpi:int8,wal_bytes:numeric,wal_fpi_bytes:numeric,wal_buffers_full:int8,stats_reset:timestamptz
pg_stat_get_backend_xact_start	f--t 0 timestamptz int4
pg_stat_get_bgwriter_buf_written_clean	f--t 0 int8 -
pg_stat_get_bgwriter_maxwritten_clean	f--t 0 int8 -
pg_stat_get_bgwriter_stat_reset_time	f--t 0 timestamptz -
pg_stat_get_blocks_fetched	f--t 0 int8 oid
pg_stat_get_blocks_hit	f--t 0 int8 oid
pg_stat_get_buf_alloc	f--t 0 int8 -
pg_stat_get_checkpointer_buffers_written	f--t 0 int8 -
pg_stat_get_checkpointer_num_performed	f--t 0 int8 -
pg_stat_get_checkpointer_num_requested	f--t 0 int8 -
pg_stat_get_checkpointer_num_timed	f--t 0 int8 -
pg_stat_get_checkpointer_restartpoints_performed	f--t 0 int8 -
pg_stat_get_checkpointer_restartpoints_requested	f--t 0 int8 -
pg_stat_get_checkpointer_restartpoints_timed	f--t 0 int8 -
pg_stat_get_checkpointer_slru_written	f--t 0 int8 -
pg_stat_get_checkpointer_stat_reset_time	f--t 0 timestamptz -
pg_stat_get_checkpointer_sync_time	f--t 0 float8 -
pg_stat_get_checkpointer_write_time	f--t 0 float8 -
pg_stat_get_db_active_time	f--t 0 float8 oid
pg_stat_get_db_blk_read_time	f--t 0 float8 oid
pg_stat_get_db_blk_write_time	f--t 0 float8 oid
pg_stat_get_db_blocks_fetched	f--t 0 int8 oid
pg_stat_get_db_blocks_hit	f--t 0 int8 oid
pg_stat_get_db_checksum_failures	f--t 0 int8 oid
pg_stat_get_db_checksum_last_failure	f--t 0 timestamptz oid
pg_stat_get_db_conflict_all	f--t 0 int8 oid
pg_stat_get_db_conflict_bufferpin	f--t 0 int8 oid
pg_stat_get_db_conflict_lock	f--t 0 int8 oid
pg_stat_get_db_conflict_logicalslot	f--t 0 int8 oid
pg_stat_get_db_conflict_snapshot	f--t 0 int8 oid
pg_stat_get_db_conflict_startup_deadlock	f--t 0 int8 oid
pg_stat_get_db_conflict_tablespace	f--t 0 int8 oid
pg_stat_get_db_deadlocks	f--t 0 int8 oid
pg_stat_get_db_idle_in_transaction_time	f--t 0 float8 oid
pg_stat_get_db_numbackends	f--t 0 int4 oid
pg_stat_get_db_parallel_workers_launched	f--t 0 int8 oid
pg_stat_get_db_parallel_workers_to_launch	f--t 0 int8 oid
pg_stat_get_db_session_time	f--t 0 float8 oid
pg_stat_get_db_sessions	f--t 0 int8 oid
pg_stat_get_db_sessions_abandoned	f--t 0 int8 oid
pg_stat_get_db_sessions_fatal	f--t 0 int8 oid
pg_stat_get_db_sessions_killed	f--t 0 int8 oid
pg_stat_get_db_stat_reset_time	f--t 0 timestamptz oid
pg_stat_get_db_temp_bytes	f--t 0 int8 oid
pg_stat_get_db_temp_files	f--t 0 int8 oid
pg_stat_get_db_tuples_deleted	f--t 0 int8 oid
pg_stat_get_db_tuples_fetched	f--t 0 int8 oid
pg_stat_get_db_tuples_inserted	f--t 0 int8 oid
pg_stat_get_db_tuples_returned	f--t 0 int8 oid
pg_stat_get_db_tuples_updated	f--t 0 int8 oid
pg_stat_get_db_xact_commit	f--t 0 int8 oid
pg_stat_get_db_xact_rollback	f--t 0 int8 oid
pg_stat_get_dead_tuples	f--t 0 int8 oid
pg_stat_get_function_calls	f--t 0 int8 oid
pg_stat_get_function_self_time	f--t 0 float8 oid
pg_stat_get_function_stat_reset_time	f--t 0 timestamptz oid
pg_stat_get_function_total_time	f--t 0 float8 oid
pg_stat_get_ins_since_vacuum	f--t 0 int8 oid
pg_stat_get_io	fs-t 0 record - - backend_type:text,object:text,context:text,reads:int8,read_bytes:numeric,read_time:float8,writes:int8,write_bytes:numeric,write_time:float8,writebacks:int8,writeback_time:float8,extends:int8,extend_bytes:numeric,extend_time:float8,hits:int8,evictions:int8,reuses:int8,fsyncs:int8,fsync_time:float8,stats_reset:timestamptz
pg_stat_get_last_analyze_time	f--t 0 timestamptz oid
pg_stat_get_last_autoanalyze_time	f--t 0 timestamptz oid
pg_stat_get_last_autovacuum_time	f--t 0 timestamptz oid
pg_stat_get_last_vacuum_time	f--t 0 timestamptz oid
pg_stat_get_lastscan	f--t 0 timestamptz oid
pg_stat_get_live_tuples	f--t 0 int8 oid
pg_stat_get_lock	fs-t 0 record - - locktype:text,waits:int8,wait_time:float8,fastpath_exceeded:int8,stats_reset:timestamptz
pg_stat_get_mod_since_analyze	f--t 0 int8 oid
pg_stat_get_numscans	f--t 0 int8 oid
pg_stat_get_progress_info	fs-t 0 record text cmdtype pid:int4,datid:oid,relid:oid,param1:int8,param2:int8,param3:int8,param4:int8,param5:int8,param6:int8,param7:int8,param8:int8,param9:int8,param10:int8,param11:int8,param12:int8,param13:int8,param14:int8,param15:int8,param16:int8,param17:int8,param18:int8,param19:int8,param20:int8
pg_stat_get_recovery	f--- 0 record - - promote_triggered:bool,last_replayed_read_lsn:pg_lsn,last_replayed_end_lsn:pg_lsn,last_replayed_tli:int4,replay_end_lsn:pg_lsn,replay_end_tli:int4,recovery_last_xact_time:timestamptz,current_chunk_start_time:timestamptz,pause_state:text
pg_stat_get_recovery_prefetch	fs-t 0 record - - stats_reset:timestamptz,prefetch:int8,hit:int8,skip_init:int8,skip_new:int8,skip_fpw:int8,skip_rep:int8,wal_distance:int4,block_distance:int4,io_depth:int4
pg_stat_get_replication_slot	f--t 0 record text slot_name slot_name:text,spill_txns:int8,spill_count:int8,spill_bytes:int8,stream_txns:int8,stream_count:int8,stream_bytes:int8,mem_exceeded_count:int8,total_txns:int8,total_bytes:int8,slotsync_skip_count:int8,slotsync_last_skip:timestamptz,stats_reset:timestamptz
pg_stat_get_slru	fs-- 0 record - - name:text,blks_zeroed:int8,blks_hit:int8,blks_read:int8,blks_written:int8,blks_exists:int8,flushes:int8,truncates:int8,stats_reset:timestamptz
pg_stat_get_snapshot_timestamp	f--t 0 timestamptz -
pg_stat_get_stat_reset_time	f--t 0 timestamptz oid
pg_stat_get_subscription	fs-- 0 record oid subid subid:oid,relid:oid,pid:int4,leader_pid:int4,received_lsn:pg_lsn,last_msg_send_time:timestamptz,last_msg_receipt_time:timestamptz,latest_end_lsn:pg_lsn,latest_end_time:timestamptz,worker_type:text
pg_stat_get_subscription_stats	f--t 0 record oid subid subid:oid,apply_error_count:int8,sync_seq_error_count:int8,sync_table_error_count:int8,confl_insert_exists:int8,confl_update_origin_differs:int8,confl_update_exists:int8,confl_update_deleted:int8,confl_update_missing:int8,confl_delete_origin_differs:int8,confl_delete_missing:int8,confl_multiple_unique_conflicts:int8,stats_reset:timestamptz
pg_stat_get_total_analyze_time	f--t 0 float8 oid
pg_stat_get_total_autoanalyze_time	f--t 0 float8 oid
pg_stat_get_total_autovacuum_time	f--t 0 float8 oid
pg_stat_get_total_vacuum_time	f--t 0 float8 oid
pg_stat_get_tuples_deleted	f--t 0 int8 oid
pg_stat_get_tuples_fetched	f--t 0 int8 oid
pg_stat_get_tuples_hot_updated	f--t 0 int8 oid
pg_stat_get_tuples_inserted	f--t 0 int8 oid
pg_stat_get_tuples_newpage_updated	f--t 0 int8 oid
pg_stat_get_tuples_returned	f--t 0 int8 oid
pg_stat_get_tuples_updated	f--t 0 int8 oid
pg_stat_get_vacuum_count	f--t 0 int8 oid
pg_stat_get_wal	f--- 0 record - - wal_records:int8,wal_fpi:int8,wal_bytes:numeric,wal_fpi_bytes:numeric,wal_buffers_full:int8,stats_reset:timestamptz
pg_stat_get_wal_receiver	f--- 0 record - - pid:int4,status:text,receive_start_lsn:pg_lsn,receive_start_tli:int4,written_lsn:pg_lsn,flushed_lsn:pg_lsn,received_tli:int4,last_msg_send_time:timestamptz,last_msg_receipt_time:timestamptz,latest_end_lsn:pg_lsn,latest_end_time:timestamptz,slot_name:text,sender_host:text,sender_port:int4,conninfo:text
pg_stat_get_wal_senders	fs-- 0 record - - pid:int4,state:text,sent_lsn:pg_lsn,write_lsn:pg_lsn,flush_lsn:pg_lsn,replay_lsn:pg_lsn,write_lag:interval,flush_lag:interval,replay_lag:interval,sync_priority:int4,sync_state:text,reply_time:timestamptz
pg_stat_get_xact_blocks_fetched	f--t 0 int8 oid
pg_stat_get_xact_blocks_hit	f--t 0 int8 oid
pg_stat_get_xact_function_calls	f--t 0 int8 oid
pg_stat_get_xact_function_self_time	f--t 0 float8 oid
pg_stat_get_xact_function_total_time	f--t 0 float8 oid
pg_stat_get_xact_numscans	f--t 0 int8 oid
pg_stat_get_xact_tuples_deleted	f--t 0 int8 oid
pg_stat_get_xact_tuples_fetched	f--t 0 int8 oid
pg_stat_get_xact_tuples_hot_updated	f--t 0 int8 oid
pg_stat_get_xact_tuples_inserted	f--t 0 int8 oid
pg_stat_get_xact_tuples_newpage_updated	f--t 0 int8 oid
pg_stat_get_xact_tuples_returned	f--t 0 int8 oid
pg_stat_get_xact_tuples_updated	f--t 0 int8 oid
pg_stat_have_stats	f--t 0 bool text,oid,int8
pg_stat_reset	f--- 0 void -
pg_stat_reset_backend_stats	f--t 0 void int4
pg_stat_reset_replication_slot	f--- 0 void text
pg_stat_reset_shared	f--- 1 void text target
pg_stat_reset_single_function_counters	f--t 0 void oid
pg_stat_reset_single_table_counters	f--t 0 void oid
pg_stat_reset_slru	f--- 1 void text target
pg_stat_reset_subscription_stats	f--- 0 void oid
pg_statistics_obj_is_visible	f--t 0 bool oid
pg_stop_making_pinned_objects	f--t 0 void -
pg_switch_wal	f--t 0 pg_lsn -
pg_sync_replication_slots	f--t 0 void -
pg_table_is_visible	f--t 0 bool oid
pg_table_size	f--t 0 int8 regclass
pg_tablespace_databases	fs-t 0 oid oid
pg_tablespace_location	f--t 0 text oid
pg_tablespace_size	f--t 0 int8 oid;f--t 0 int8 name
pg_terminate_backend	f--t 1 bool int4,int8 pid,timeout
pg_timezone_abbrevs_abbrevs	fs-t 0 record - - abbrev:text,utc_offset:interval,is_dst:bool
pg_timezone_abbrevs_zone	fs-t 0 record - - abbrev:text,utc_offset:interval,is_dst:bool
pg_timezone_names	fs-t 0 record - - name:text,abbrev:text,utc_offset:interval,is_dst:bool
pg_total_relation_size	f--t 0 int8 regclass
pg_trigger_depth	f--t 0 int4 -
pg_try_advisory_lock	f--t 0 bool int8;f--t 0 bool int4,int4
pg_try_advisory_lock_shared	f--t 0 bool int8;f--t 0 bool int4,int4
pg_try_advisory_xact_lock	f--t 0 bool int8;f--t 0 bool int4,int4
pg_try_advisory_xact_lock_shared	f--t 0 bool int8;f--t 0 bool int4,int4
pg_ts_config_is_visible	f--t 0 bool oid
pg_ts_dict_is_visible	f--t 0 bool oid
pg_ts_parser_is_visible	f--t 0 bool oid
pg_ts_template_is_visible	f--t 0 bool oid
pg_type_is_visible	f--t 0 bool oid
pg_typeof	f--- 0 regtype any
pg_visible_in_snapshot	f--t 0 bool xid8,pg_snapshot
pg_wal_lsn_diff	f--t 0 numeric pg_lsn,pg_lsn
pg_wal_replay_pause	f--t 0 void -
pg_wal_replay_resume	f--t 0 void -
pg_wal_summary_contents	fs-t 0 record int8,pg_lsn,pg_lsn tli,start_lsn,end_lsn relfilenode:oid,reltablespace:oid,reldatabase:oid,relforknumber:int2,relblocknumber:int8,is_limit_block:bool
pg_walfile_name	f--t 0 text pg_lsn
pg_walfile_name_offset	f--t 0 record pg_lsn lsn file_name:text,file_offset:int4
pg_xact_commit_timestamp	f--t 0 timestamptz xid
pg_xact_commit_timestamp_origin	f--t 0 record xid xid timestamp:timestamptz,roident:oid
pg_xact_status	f--t 0 text xid8
phraseto_tsquery	f--t 0 tsquery regconfig,text;f--t 0 tsquery text
pi	f--t 0 float8 -
plainto_tsquery	f--t 0 tsquery regconfig,text;f--t 0 tsquery text
point	f--t 0 point circle;f--t 0 point float8,float8;f--t 0 point lseg;f--t 0 point box;f--t 0 point polygon
point_above	f--t 0 bool point,point
point_add	f--t 0 point point,point
point_below	f--t 0 bool point,point
point_distance	f--t 0 float8 point,point
point_div	f--t 0 point point,point
point_eq	f--t 0 bool point,point
point_horiz	f--t 0 bool point,point
point_in	f--t 0 point cstring
point_left	f--t 0 bool point,point
point_mul	f--t 0 point point,point
point_ne	f--t 0 bool point,point
point_out	f--t 0 cstring point
point_right	f--t 0 bool point,point
point_send	f--t 0 bytea point
point_sub	f--t 0 point point,point
point_vert	f--t 0 bool point,point
poly_above	f--t 0 bool polygon,polygon
poly_below	f--t 0 bool polygon,polygon
poly_center	f--t 0 point polygon
poly_contain	f--t 0 bool polygon,polygon
poly_contain_pt	f--t 0 bool polygon,point
poly_contained	f--t 0 bool polygon,polygon
poly_distance	f--t 0 float8 polygon,polygon
poly_in	f--t 0 polygon cstring
poly_left	f--t 0 bool polygon,polygon
poly_npoints	f--t 0 int4 polygon
poly_out	f--t 0 cstring polygon
poly_overabove	f--t 0 bool polygon,polygon
poly_overbelow	f--t 0 bool polygon,polygon
poly_overlap	f--t 0 bool polygon,polygon
poly_overleft	f--t 0 bool polygon,polygon
poly_overright	f--t 0 bool polygon,polygon
poly_right	f--t 0 bool polygon,polygon
poly_same	f--t 0 bool polygon,polygon
poly_send	f--t 0 bytea polygon
polygon	f--t 0 polygon box;f--t 0 polygon path;f--t 0 polygon int4,circle;f--t 0 polygon circle
popen	f--t 0 path path
position	f--t 0 int4 text,text;f--t 0 int4 bit,bit;f--t 0 int4 bytea,bytea
postgresql_fdw_validator	f--t 0 bool _text,oid
pow	f--t 0 float8 float8,float8;f--t 0 numeric numeric,numeric
power	f--t 0 float8 float8,float8;f--t 0 numeric numeric,numeric
pt_contained_circle	f--t 0 bool point,circle
pt_contained_poly	f--t 0 bool point,polygon
query_to_xml	f--t 0 xml text,bool,bool,text query,nulls,tableforest,targetns
query_to_xml_and_xmlschema	f--t 0 xml text,bool,bool,text query,nulls,tableforest,targetns
query_to_xmlschema	f--t 0 xml text,bool,bool,text query,nulls,tableforest,targetns
querytree	f--t 0 text tsquery
quote_ident	f--t 0 text text
quote_literal	f--t 0 text text;f--t 0 text anyelement
quote_nullable	f--- 0 text text;f--- 0 text anyelement
radians	f--t 0 float8 float8
radius	f--t 0 float8 circle
random	f--t 0 float8 -;f--t 0 int4 int4,int4 min,max;f--t 0 int8 int8,int8 min,max;f--t 0 numeric numeric,numeric min,max;f--t 0 date date,date min,max;f--t 0 timestamp timestamp,timestamp min,max;f--t 0 timestamptz timestamptz,timestamptz min,max
random_normal	f--t 2 float8 float8,float8 mean,stddev
range_adjacent	f--t 0 bool anyrange,anyrange
range_adjacent_multirange	f--t 0 bool anyrange,anymultirange
range_after	f--t 0 bool anyrange,anyrange
range_after_multirange	f--t 0 bool anyrange,anymultirange
range_agg	a--- 0 anymultirange anyrange;a--- 0 anymultirange anymultirange
range_before	f--t 0 bool anyrange,anyrange
range_before_multirange	f--t 0 bool anyrange,anymultirange
range_cmp	f--t 0 int4 anyrange,anyrange
range_contained_by	f--t 0 bool anyrange,anyrange
range_contained_by_multirange	f--t 0 bool anyrange,anymultirange
range_contains	f--t 0 bool anyrange,anyrange
range_contains_elem	f--t 0 bool anyrange,anyelement
range_contains_multirange	f--t 0 bool anyrange,anymultirange
range_eq	f--t 0 bool anyrange,anyrange
range_ge	f--t 0 bool anyrange,anyrange
range_gt	f--t 0 bool anyrange,anyrange
range_in	f--t 0 anyrange cstring,oid,int4
range_intersect	f--t 0 anyrange anyrange,anyrange
range_intersect_agg	a--- 0 anyrange anyrange;a--- 0 anymultirange anymultirange
range_intersect_agg_transfn	f--t 0 anyrange anyrange,anyrange
range_le	f--t 0 bool anyrange,anyrange
range_lt	f--t 0 bool anyrange,anyrange
range_merge	f--t 0 anyrange anyrange,anyrange;f--t 0 anyrange anymultirange
range_minus	f--t 0 anyrange anyrange,anyrange
range_minus_multi	fs-t 0 anyrange anyrange,anyrange
range_ne	f--t 0 bool anyrange,anyrange
range_out	f--t 0 cstring anyrange
range_overlaps	f--t 0 bool anyrange,anyrange
range_overlaps_multirange	f--t 0 bool anyrange,anymultirange
range_overleft	f--t 0 bool anyrange,anyrange
range_overleft_multirange	f--t 0 bool anyrange,anymultirange
range_overright	f--t 0 bool anyrange,anyrange
range_overright_multirange	f--t 0 bool anyrange,anymultirange
range_send	f--t 0 bytea anyrange
range_union	f--t 0 anyrange anyrange,anyrange
rank	w--- 0 int8 -;h-v- 0 int8 any
record_eq	f--t 0 bool record,record
record_ge	f--t 0 bool record,record
record_gt	f--t 0 bool record,record
record_image_eq	f--t 0 bool record,record
record_image_ge	f--t 0 bool record,record
record_image_gt	f--t 0 bool record,record
record_image_le	f--t 0 bool record,record
record_image_lt	f--t 0 bool record,record
record_image_ne	f--t 0 bool record,record
record_in	f--t 0 record cstring,oid,int4
record_larger	f--t 0 record record,record
record_le	f--t 0 bool record,record
record_lt	f--t 0 bool record,record
record_ne	f--t 0 bool record,record
record_out	f--t 0 cstring record
record_send	f--t 0 bytea record
record_smaller	f--t 0 record record,record
regclass	f--t 0 regclass text
regclassin	f--t 0 regclass cstring
regclassout	f--t 0 cstring regclass
regclasssend	f--t 0 bytea regclass
regcollationin	f--t 0 regcollation cstring
regcollationout	f--t 0 cstring regcollation
regcollationsend	f--t 0 bytea regcollation
regconfigin	f--t 0 regconfig cstring
regconfigout	f--t 0 cstring regconfig
regconfigsend	f--t 0 bytea regconfig
regdatabasein	f--t 0 regdatabase cstring
regdatabaseout	f--t 0 cstring regdatabase
regdatabasesend	f--t 0 bytea regdatabase
regdictionaryin	f--t 0 regdictionary cstring
regdictionaryout	f--t 0 cstring regdictionary
regdictionarysend	f--t 0 bytea regdictionary
regexp_count	f--t 0 int4 text,text string,pattern;f--t 0 int4 text,text,int4 string,pattern,start;f--t 0 int4 text,text,int4,text string,pattern,start,flags
regexp_instr	f--t 0 int4 text,text string,pattern;f--t 0 int4 text,text,int4 string,pattern,start;f--t 0 int4 text,text,int4,int4 string,pattern,start,N;f--t 0 int4 text,text,int4,int4,int4 string,pattern,start,N,endoption;f--t 0 int4 text,text,int4,int4,int4,text string,pattern,start,N,endoption,flags;f--t 0 int4 text,text,int4,int4,int4,text,int4 string,pattern,start,N,endoption,flags,subexpr
regexp_like	f--t 0 bool text,text string,pattern;f--t 0 bool text,text,text string,pattern,flags
regexp_match	f--t 0 _text text,text string,pattern;f--t 0 _text text,text,text string,pattern,flags
regexp_matches	fs-t 0 _text text,text string,pattern;fs-t 0 _text text,text,text string,pattern,flags
regexp_replace	f--t 0 text text,text,text string,pattern,replacement;f--t 0 text text,text,text,text string,pattern,replacement,flags;f--t 0 text text,text,text,int4,int4,text string,pattern,replacement,start,N,flags;f--t 0 text text,text,text,int4,int4 string,pattern,replacement,start,N;f--t 0 text text,text,text,int4 string,pattern,replacement,start
regexp_split_to_array	f--t 0 _text text,text string,pattern;f--t 0 _text text,text,text string,pattern,flags
regexp_split_to_table	fs-t 0 text text,text string,pattern;fs-t 0 text text,text,text string,pattern,flags
regexp_substr	f--t 0 text text,text string,pattern;f--t 0 text text,text,int4 string,pattern,start;f--t 0 text text,text,int4,int4 string,pattern,start,N;f--t 0 text text,text,int4,int4,text string,pattern,start,N,flags;f--t 0 text text,text,int4,int4,text,int4 string,pattern,start,N,flags,subexpr
regnamespacein	f--t 0 regnamespace cstring
regnamespaceout	f--t 0 cstring regnamespace
regnamespacesend	f--t 0 bytea regnamespace
regoperatorin	f--t 0 regoperator cstring
regoperatorout	f--t 0 cstring regoperator
regoperatorsend	f--t 0 bytea regoperator
regoperin	f--t 0 regoper cstring
regoperout	f--t 0 cstring regoper
regopersend	f--t 0 bytea regoper
regprocedurein	f--t 0 regprocedure cstring
regprocedureout	f--t 0 cstring regprocedure
regproceduresend	f--t 0 bytea regprocedure
regprocin	f--t 0 regproc cstring
regprocout	f--t 0 cstring regproc
regprocsend	f--t 0 bytea regproc
regr_avgx	a--- 0 float8 float8,float8
regr_avgy	a--- 0 float8 float8,float8
regr_count	a--- 0 int8 float8,float8
regr_intercept	a--- 0 float8 float8,float8
regr_r2	a--- 0 float8 float8,float8
regr_slope	a--- 0 float8 float8,float8
regr_sxx	a--- 0 float8 float8,float8
regr_sxy	a--- 0 float8 float8,float8
regr_syy	a--- 0 float8 float8,float8
regrolein	f--t 0 regrole cstring
regroleout	f--t 0 cstring regrole
regrolesend	f--t 0 bytea regrole
regtypein	f--t 0 regtype cstring
regtypeout	f--t 0 cstring regtype
regtypesend	f--t 0 bytea regtype
repeat	f--t 0 text text,int4
replace	f--t 0 text text,text,text
reverse	f--t 0 bytea bytea;f--t 0 text text
right	f--t 0 text text,int4
round	f--t 0 float8 float8;f--t 0 numeric numeric,int4;f--t 0 numeric numeric
row_number	w--- 0 int8 -
row_security_active	f--t 0 bool oid;f--t 0 bool text
row_to_json	f--t 0 json record;f--t 0 json record,bool
rpad	f--t 0 text text,int4,text;f--t 0 text text,int4
rtrim	f--t 0 text text,text;f--t 0 text text;f--t 0 bytea bytea,bytea
satisfies_hash_partition	f-v- 0 bool oid,int4,int4,any
scale	f--t 0 int4 numeric
schema_to_xml	f--t 0 xml name,bool,bool,text schema,nulls,tableforest,targetns
schema_to_xml_and_xmlschema	f--t 0 xml name,bool,bool,text schema,nulls,tableforest,targetns
schema_to_xmlschema	f--t 0 xml name,bool,bool,text schema,nulls,tableforest,targetns
session_user	f--t 0 name -
set_bit	f--t 0 bytea bytea,int8,int4;f--t 0 bit bit,int4,int4
set_byte	f--t 0 bytea bytea,int4,int4
set_config	f--- 0 text text,text,bool
set_masklen	f--t 0 inet inet,int4;f--t 0 cidr cidr,int4
setseed	f--t 0 void float8
setval	f--t 0 int8 regclass,int8;f--t 0 int8 regclass,int8,bool
setweight	f--t 0 tsvector tsvector,char;f--t 0 tsvector tsvector,char,_text
sha224	f--t 0 bytea bytea
sha256	f--t 0 bytea bytea
sha384	f--t 0 bytea bytea
sha512	f--t 0 bytea bytea
shell_in	f--- 0 void cstring
shell_out	f--t 0 cstring void
shobj_description	f--t 0 text oid,name
sign	f--t 0 float8 float8;f--t 0 numeric numeric
similar_escape	f--- 0 text text,text
similar_to_escape	f--t 0 text text,text;f--t 0 text text
sin	f--t 0 float8 float8
sind	f--t 0 float8 float8
sinh	f--t 0 float8 float8
slope	f--t 0 float8 point,point
spg_poly_quad_compress	f--t 0 box polygon
split_part	f--t 0 text text,text,int4
sqrt	f--t 0 float8 float8;f--t 0 numeric numeric
starts_with	f--t 0 bool text,text
statement_timestamp	f--t 0 timestamptz -
stddev	a--- 0 numeric int8;a--- 0 numeric int4;a--- 0 numeric int2;a--- 0 float8 float4;a--- 0 float8 float8;a--- 0 numeric numeric
stddev_pop	a--- 0 numeric int8;a--- 0 numeric int4;a--- 0 numeric int2;a--- 0 float8 float4;a--- 0 float8 float8;a--- 0 numeric numeric
stddev_samp	a--- 0 numeric int8;a--- 0 numeric int4;a--- 0 numeric int2;a--- 0 float8 float4;a--- 0 float8 float8;a--- 0 numeric numeric
string_agg	a--- 0 text text,text value,delimiter;a--- 0 bytea bytea,bytea value,delimiter
string_to_array	f--- 0 _text text,text;f--- 0 _text text,text,text
string_to_table	fs-- 0 text text,text;fs-- 0 text text,text,text
strip	f--t 0 tsvector tsvector
strpos	f--t 0 int4 text,text
substr	f--t 0 text text,int4,int4;f--t 0 text text,int4;f--t 0 bytea bytea,int4,int4;f--t 0 bytea bytea,int4
substring	f--t 0 text text,int4,int4;f--t 0 text text,int4;f--t 0 bit bit,int4,int4;f--t 0 bit bit,int4;f--t 0 bytea bytea,int4,int4;f--t 0 bytea bytea,int4;f--t 0 text text,text;f--t 0 text text,text,text
sum	a--- 0 numeric int8;a--- 0 int8 int4;a--- 0 int8 int2;a--- 0 float4 float4;a--- 0 float8 float8;a--- 0 money money;a--- 0 interval interval;a--- 0 numeric numeric
system_user	f--t 0 text -
table_am_handler_in	f--- 0 table_am_handler cstring
table_am_handler_out	f--t 0 cstring table_am_handler
table_to_xml	f--t 0 xml regclass,bool,bool,text tbl,nulls,tableforest,targetns
table_to_xml_and_xmlschema	f--t 0 xml regclass,bool,bool,text tbl,nulls,tableforest,targetns
table_to_xmlschema	f--t 0 xml regclass,bool,bool,text tbl,nulls,tableforest,targetns
tan	f--t 0 float8 float8
tand	f--t 0 float8 float8
tanh	f--t 0 float8 float8
text	f--t 0 text bpchar;f--t 0 text name;f--t 0 text char;f--t 0 text inet;f--t 0 text bool;f--t 0 text xml
text_ge	f--t 0 bool text,text
text_gt	f--t 0 bool text,text
text_larger	f--t 0 text text,text
text_le	f--t 0 bool text,text
text_lt	f--t 0 bool text,text
text_pattern_ge	f--t 0 bool text,text
text_pattern_gt	f--t 0 bool text,text
text_pattern_le	f--t 0 bool text,text
text_pattern_lt	f--t 0 bool text,text
text_smaller	f--t 0 text text,text
textanycat	f--t 0 text text,anynonarray
textcat	f--t 0 text text,text
texteq	f--t 0 bool text,text
texteqname	f--t 0 bool text,name
textgename	f--t 0 bool text,name
textgtname	f--t 0 bool text,name
texticlike	f--t 0 bool text,text
texticnlike	f--t 0 bool text,text
texticregexeq	f--t 0 bool text,text
texticregexne	f--t 0 bool text,text
textin	f--t 0 text cstring
textlen	f--t 0 int4 text
textlename	f--t 0 bool text,name
textlike	f--t 0 bool text,text
textltname	f--t 0 bool text,name
textne	f--t 0 bool text,text
textnename	f--t 0 bool text,name
textnlike	f--t 0 bool text,text
textout	f--t 0 cstring text
textregexeq	f--t 0 bool text,text
textregexne	f--t 0 bool text,text
textsend	f--t 0 bytea text
tid_block	f--t 0 int8 tid
tid_offset	f--t 0 int4 tid
tideq	f--t 0 bool tid,tid
tidge	f--t 0 bool tid,tid
tidgt	f--t 0 bool tid,tid
tidin	f--t 0 tid cstring
tidlarger	f--t 0 tid tid,tid
tidle	f--t 0 bool tid,tid
tidlt	f--t 0 bool tid,tid
tidne	f--t 0 bool tid,tid
tidout	f--t 0 cstring tid
tidsend	f--t 0 bytea tid
tidsmaller	f--t 0 tid tid,tid
time	f--t 0 time timestamp;f--t 0 time interval;f--t 0 time time,int4;f--t 0 time timestamptz;f--t 0 time timetz
time_cmp	f--t 0 int4 time,time
time_eq	f--t 0 bool time,time
time_ge	f--t 0 bool time,time
time_gt	f--t 0 bool time,time
time_hash	f--t 0 int4 time
time_hash_extended	f--t 0 int8 time,int8
time_in	f--t 0 time cstring,oid,int4
time_larger	f--t 0 time time,time
time_le	f--t 0 bool time,time
time_lt	f--t 0 bool time,time
time_mi_interval	f--t 0 time time,interval
time_mi_time	f--t 0 interval time,time
time_ne	f--t 0 bool time,time
time_out	f--t 0 cstring time
time_pl_interval	f--t 0 time time,interval
time_send	f--t 0 bytea time
time_smaller	f--t 0 time time,time
timedate_pl	f--t 0 timestamp time,date
timeofday	f--t 0 text -
timestamp	f--t 0 timestamp timestamp,int4;f--t 0 timestamp date;f--t 0 timestamp date,time;f--t 0 timestamp timestamptz
timestamp_cmp	f--t 0 int4 timestamp,timestamp
timestamp_cmp_date	f--t 0 int4 timestamp,date
timestamp_cmp_timestamptz	f--t 0 int4 timestamp,timestamptz
timestamp_eq	f--t 0 bool timestamp,timestamp
timestamp_eq_date	f--t 0 bool timestamp,date
timestamp_eq_timestamptz	f--t 0 bool timestamp,timestamptz
timestamp_ge	f--t 0 bool timestamp,timestamp
timestamp_ge_date	f--t 0 bool timestamp,date
timestamp_ge_timestamptz	f--t 0 bool timestamp,timestamptz
timestamp_gt	f--t 0 bool timestamp,timestamp
timestamp_gt_date	f--t 0 bool timestamp,date
timestamp_gt_timestamptz	f--t 0 bool timestamp,timestamptz
timestamp_hash	f--t 0 int4 timestamp
timestamp_hash_extended	f--t 0 int8 timestamp,int8
timestamp_in	f--t 0 timestamp cstring,oid,int4
timestamp_larger	f--t 0 timestamp timestamp,timestamp
timestamp_le	f--t 0 bool timestamp,timestamp
timestamp_le_date	f--t 0 bool timestamp,date
timestamp_le_timestamptz	f--t 0 bool timestamp,timestamptz
timestamp_lt	f--t 0 bool timestamp,timestamp
timestamp_lt_date	f--t 0 bool timestamp,date
timestamp_lt_timestamptz	f--t 0 bool timestamp,timestamptz
timestamp_mi	f--t 0 interval timestamp,timestamp
timestamp_mi_interval	f--t 0 timestamp timestamp,interval
timestamp_ne	f--t 0 bool timestamp,timestamp
timestamp_ne_date	f--t 0 bool timestamp,date
timestamp_ne_timestamptz	f--t 0 bool timestamp,timestamptz
timestamp_out	f--t 0 cstring timestamp
timestamp_pl_interval	f--t 0 timestamp timestamp,interval
timestamp_send	f--t 0 bytea timestamp
timestamp_smaller	f--t 0 timestamp timestamp,timestamp
timestamptypmodin	f--t 0 int4 _cstring
timestamptypmodout	f--t 0 cstring int4
timestamptz	f--t 0 timestamptz date;f--t 0 timestamptz date,time;f--t 0 timestamptz date,timetz;f--t 0 timestamptz timestamptz,int4;f--t 0 timestamptz timestamp
timestamptz_cmp	f--t 0 int4 timestamptz,timestamptz
timestamptz_cmp_date	f--t 0 int4 timestamptz,date
timestamptz_cmp_timestamp	f--t 0 int4 timestamptz,timestamp
timestamptz_eq	f--t 0 bool timestamptz,timestamptz
timestamptz_eq_date	f--t 0 bool timestamptz,date
timestamptz_eq_timestamp	f--t 0 bool timestamptz,timestamp
timestamptz_ge	f--t 0 bool timestamptz,timestamptz
timestamptz_ge_date	f--t 0 bool timestamptz,date
timestamptz_ge_timestamp	f--t 0 bool timestamptz,timestamp
timestamptz_gt	f--t 0 bool timestamptz,timestamptz
timestamptz_gt_date	f--t 0 bool timestamptz,date
timestamptz_gt_timestamp	f--t 0 bool timestamptz,timestamp
timestamptz_hash	f--t 0 int4 timestamptz
timestamptz_hash_extended	f--t 0 int8 timestamptz,int8
timestamptz_in	f--t 0 timestamptz cstring,oid,int4
timestamptz_larger	f--t 0 timestamptz timestamptz,timestamptz
timestamptz_le	f--t 0 bool timestamptz,timestamptz
timestamptz_le_date	f--t 0 bool timestamptz,date
timestamptz_le_timestamp	f--t 0 bool timestamptz,timestamp
timestamptz_lt	f--t 0 bool timestamptz,timestamptz
timestamptz_lt_date	f--t 0 bool timestamptz,date
timestamptz_lt_timestamp	f--t 0 bool timestamptz,timestamp
timestamptz_mi	f--t 0 interval timestamptz,timestamptz
timestamptz_mi_interval	f--t 0 timestamptz timestamptz,interval
timestamptz_ne	f--t 0 bool timestamptz,timestamptz
timestamptz_ne_date	f--t 0 bool timestamptz,date
timestamptz_ne_timestamp	f--t 0 bool timestamptz,timestamp
timestamptz_out	f--t 0 cstring timestamptz
timestamptz_pl_interval	f--t 0 timestamptz timestamptz,interval
timestamptz_send	f--t 0 bytea timestamptz
timestamptz_smaller	f--t 0 timestamptz timestamptz,timestamptz
timestamptztypmodin	f--t 0 int4 _cstring
timestamptztypmodout	f--t 0 cstring int4
timetypmodin	f--t 0 int4 _cstring
timetypmodout	f--t 0 cstring int4
timetz	f--t 0 timetz timestamptz;f--t 0 timetz timetz,int4;f--t 0 timetz time
timetz_cmp	f--t 0 int4 timetz,timetz
timetz_eq	f--t 0 bool timetz,timetz
timetz_ge	f--t 0 bool timetz,timetz
timetz_gt	f--t 0 bool timetz,timetz
timetz_hash	f--t 0 int4 timetz
timetz_hash_extended	f--t 0 int8 timetz,int8
timetz_in	f--t 0 timetz cstring,oid,int4
timetz_larger	f--t 0 timetz timetz,timetz
timetz_le	f--t 0 bool timetz,timetz
timetz_lt	f--t 0 bool timetz,timetz
timetz_mi_interval	f--t 0 timetz timetz,interval
timetz_ne	f--t 0 bool timetz,timetz
timetz_out	f--t 0 cstring timetz
timetz_pl_interval	f--t 0 timetz timetz,interval
timetz_send	f--t 0 bytea timetz
timetz_smaller	f--t 0 timetz timetz,timetz
timetzdate_pl	f--t 0 timestamptz timetz,date
timetztypmodin	f--t 0 int4 _cstring
timetztypmodout	f--t 0 cstring int4
timezone	f--t 0 timestamp interval,timestamptz;f--t 0 timestamp text,timestamptz;f--t 0 timestamp timestamptz;f--t 0 timetz text,timetz;f--t 0 timetz interval,timetz;f--t 0 timetz timetz;f--t 0 timestamptz text,timestamp;f--t 0 timestamptz interval,timestamp;f--t 0 timestamptz timestamp
to_ascii	f--t 0 text text;f--t 0 text text,int4;f--t 0 text text,name
to_bin	f--t 0 text int4;f--t 0 text int8
to_char	f--t 0 text timestamptz,text;f--t 0 text numeric,text;f--t 0 text int4,text;f--t 0 text int8,text;f--t 0 text float4,text;f--t 0 text float8,text;f--t 0 text interval,text;f--t 0 text timestamp,text
to_date	f--t 0 date text,text
to_hex	f--t 0 text int4;f--t 0 text int8
to_json	f--t 0 json anyelement
to_jsonb	f--t 0 jsonb anyelement
to_number	f--t 0 numeric text,text
to_oct	f--t 0 text int4;f--t 0 text int8
to_regclass	f--t 0 regclass text
to_regcollation	f--t 0 regcollation text
to_regdatabase	f--t 0 regdatabase text
to_regnamespace	f--t 0 regnamespace text
to_regoper	f--t 0 regoper text
to_regoperator	f--t 0 regoperator text
to_regproc	f--t 0 regproc text
to_regprocedure	f--t 0 regprocedure text
to_regrole	f--t 0 regrole text
to_regtype	f--t 0 regtype text
to_regtypemod	f--t 0 int4 text
to_timestamp	f--t 0 timestamptz float8;f--t 0 timestamptz text,text
to_tsquery	f--t 0 tsquery regconfig,text;f--t 0 tsquery text
to_tsvector	f--t 0 tsvector regconfig,text;f--t 0 tsvector text;f--t 0 tsvector jsonb;f--t 0 tsvector json;f--t 0 tsvector regconfig,jsonb;f--t 0 tsvector regconfig,json
transaction_timestamp	f--t 0 timestamptz -
translate	f--t 0 text text,text,text
trim_array	f--t 0 anyarray anyarray,int4
trim_scale	f--t 0 numeric numeric
trunc	f--t 0 float8 float8;f--t 0 macaddr macaddr;f--t 0 macaddr8 macaddr8;f--t 0 numeric numeric,int4;f--t 0 numeric numeric
ts_debug	fs-t 0 record regconfig,text config,document alias:text,description:text,token:text,dictionaries:_regdictionary,dictionary:regdictionary,lexemes:_text;fs-t 0 record text document alias:text,description:text,token:text,dictionaries:_regdictionary,dictionary:regdictionary,lexemes:_text
ts_delete	f--t 0 tsvector tsvector,text;f--t 0 tsvector tsvector,_text
ts_filter	f--t 0 tsvector tsvector,_char
ts_headline	f--t 0 text regconfig,text,tsquery,text;f--t 0 text regconfig,text,tsquery;f--t 0 text text,tsquery,text;f--t 0 text text,tsquery;f--t 0 jsonb regconfig,jsonb,tsquery,text;f--t 0 jsonb regconfig,jsonb,tsquery;f--t 0 jsonb jsonb,tsquery,text;f--t 0 jsonb jsonb,tsquery;f--t 0 json regconfig,json,tsquery,text;f--t 0 json regconfig,json,tsquery;f--t 0 json json,tsquery,text;f--t 0 json json,tsquery
ts_lexize	f--t 0 _text regdictionary,text
ts_match_qv	f--t 0 bool tsquery,tsvector
ts_match_tq	f--t 0 bool text,tsquery
ts_match_tt	f--t 0 bool text,text
ts_match_vq	f--t 0 bool tsvector,tsquery
ts_parse	fs-t 0 record oid,text parser_oid,txt tokid:int4,token:text;fs-t 0 record text,text parser_name,txt tokid:int4,token:text
ts_rank	f--t 0 float4 _float4,tsvector,tsquery,int4;f--t 0 float4 _float4,tsvector,tsquery;f--t 0 float4 tsvector,tsquery,int4;f--t 0 float4 tsvector,tsquery
ts_rank_cd	f--t 0 float4 _float4,tsvector,tsquery,int4;f--t 0 float4 _float4,tsvector,tsquery;f--t 0 float4 tsvector,tsquery,int4;f--t 0 float4 tsvector,tsquery
ts_rewrite	f--t 0 tsquery tsquery,tsquery,tsquery;f--t 0 tsquery tsquery,text
ts_stat	fs-t 0 record text query word:text,ndoc:int4,nentry:int4;fs-t 0 record text,text query,weights word:text,ndoc:int4,nentry:int4
ts_token_type	fs-t 0 record oid parser_oid tokid:int4,alias:text,description:text;fs-t 0 record text parser_name tokid:int4,alias:text,description:text
tsm_handler_in	f--- 0 tsm_handler cstring
tsm_handler_out	f--t 0 cstring tsm_handler
tsmultirange	f--t 0 tsmultirange -;f--t 0 tsmultirange tsrange;f-vt 0 tsmultirange _tsrange
tsq_mcontained	f--t 0 bool tsquery,tsquery
tsq_mcontains	f--t 0 bool tsquery,tsquery
tsquery_and	f--t 0 tsquery tsquery,tsquery
tsquery_cmp	f--t 0 int4 tsquery,tsquery
tsquery_eq	f--t 0 bool tsquery,tsquery
tsquery_ge	f--t 0 bool tsquery,tsquery
tsquery_gt	f--t 0 bool tsquery,tsquery
tsquery_le	f--t 0 bool tsquery,tsquery
tsquery_lt	f--t 0 bool tsquery,tsquery
tsquery_ne	f--t 0 bool tsquery,tsquery
tsquery_not	f--t 0 tsquery tsquery
tsquery_or	f--t 0 tsquery tsquery,tsquery
tsquery_phrase	f--t 0 tsquery tsquery,tsquery;f--t 0 tsquery tsquery,tsquery,int4
tsqueryin	f--t 0 tsquery cstring
tsqueryout	f--t 0 cstring tsquery
tsquerysend	f--t 0 bytea tsquery
tsrange	f--- 0 tsrange timestamp,timestamp;f--- 0 tsrange timestamp,timestamp,text
tsrange_subdiff	f--t 0 float8 timestamp,timestamp
tstzmultirange	f--t 0 tstzmultirange -;f--t 0 tstzmultirange tstzrange;f-vt 0 tstzmultirange _tstzrange
tstzrange	f--- 0 tstzrange timestamptz,timestamptz;f--- 0 tstzrange timestamptz,timestamptz,text
tstzrange_subdiff	f--t 0 float8 timestamptz,timestamptz
tsvector_cmp	f--t 0 int4 tsvector,tsvector
tsvector_concat	f--t 0 tsvector tsvector,tsvector
tsvector_eq	f--t 0 bool tsvector,tsvector
tsvector_ge	f--t 0 bool tsvector,tsvector
tsvector_gt	f--t 0 bool tsvector,tsvector
tsvector_le	f--t 0 bool tsvector,tsvector
tsvector_lt	f--t 0 bool tsvector,tsvector
tsvector_ne	f--t 0 bool tsvector,tsvector
tsvector_to_array	f--t 0 _text tsvector
tsvectorin	f--t 0 tsvector cstring
tsvectorout	f--t 0 cstring tsvector
tsvectorsend	f--t 0 bytea tsvector
txid_current	f--t 0 int8 -
txid_current_if_assigned	f--t 0 int8 -
txid_current_snapshot	f--t 0 txid_snapshot -
txid_snapshot_in	f--t 0 txid_snapshot cstring
txid_snapshot_out	f--t 0 cstring txid_snapshot
txid_snapshot_send	f--t 0 bytea txid_snapshot
txid_snapshot_xip	fs-t 0 int8 txid_snapshot
txid_snapshot_xmax	f--t 0 int8 txid_snapshot
txid_snapshot_xmin	f--t 0 int8 txid_snapshot
txid_status	f--t 0 text int8
txid_visible_in_snapshot	f--t 0 bool int8,txid_snapshot
unicode_assigned	f--t 0 bool text
unicode_version	f--t 0 text -
unistr	f--t 0 text text
unknownin	f--t 0 unknown cstring
unknownout	f--t 0 cstring unknown
unknownsend	f--t 0 bytea unknown
unnest	fs-t 0 anyelement anyarray;fs-t 0 record tsvector tsvector lexeme:text,positions:_int2,weights:_text;fs-t 0 anyrange anymultirange
upper	f--t 0 text text;f--t 0 anyelement anyrange;f--t 0 anyelement anymultirange
upper_inc	f--t 0 bool anyrange;f--t 0 bool anymultirange
upper_inf	f--t 0 bool anyrange;f--t 0 bool anymultirange
uuid	f--t 0 uuid bytea
uuid_cmp	f--t 0 int4 uuid,uuid
uuid_eq	f--t 0 bool uuid,uuid
uuid_extract_timestamp	f--t 0 timestamptz uuid
uuid_extract_version	f--t 0 int2 uuid
uuid_ge	f--t 0 bool uuid,uuid
uuid_gt	f--t 0 bool uuid,uuid
uuid_hash	f--t 0 int4 uuid
uuid_hash_extended	f--t 0 int8 uuid,int8
uuid_in	f--t 0 uuid cstring
uuid_le	f--t 0 bool uuid,uuid
uuid_lt	f--t 0 bool uuid,uuid
uuid_ne	f--t 0 bool uuid,uuid
uuid_out	f--t 0 cstring uuid
uuid_send	f--t 0 bytea uuid
uuidv4	f--t 0 uuid -
uuidv7	f--t 0 uuid -;f--t 0 uuid interval shift
var_pop	a--- 0 numeric int8;a--- 0 numeric int4;a--- 0 numeric int2;a--- 0 float8 float4;a--- 0 float8 float8;a--- 0 numeric numeric
var_samp	a--- 0 numeric int8;a--- 0 numeric int4;a--- 0 numeric int2;a--- 0 float8 float4;a--- 0 float8 float8;a--- 0 numeric numeric
varbit	f--t 0 varbit varbit,int4,bool
varbit_in	f--t 0 varbit cstring,oid,int4
varbit_out	f--t 0 cstring varbit
varbit_send	f--t 0 bytea varbit
varbitcmp	f--t 0 int4 varbit,varbit
varbiteq	f--t 0 bool varbit,varbit
varbitge	f--t 0 bool varbit,varbit
varbitgt	f--t 0 bool varbit,varbit
varbitle	f--t 0 bool varbit,varbit
varbitlt	f--t 0 bool varbit,varbit
varbitne	f--t 0 bool varbit,varbit
varbittypmodin	f--t 0 int4 _cstring
varbittypmodout	f--t 0 cstring int4
varchar	f--t 0 varchar varchar,int4,bool;f--t 0 varchar name
varcharin	f--t 0 varchar cstring,oid,int4
varcharout	f--t 0 cstring varchar
varcharsend	f--t 0 bytea varchar
varchartypmodin	f--t 0 int4 _cstring
varchartypmodout	f--t 0 cstring int4
variance	a--- 0 numeric int8;a--- 0 numeric int4;a--- 0 numeric int2;a--- 0 float8 float4;a--- 0 float8 float8;a--- 0 numeric numeric
version	f--t 0 text -
void_in	f--t 0 void cstring
void_out	f--t 0 cstring void
void_send	f--t 0 bytea void
websearch_to_tsquery	f--t 0 tsquery regconfig,text;f--t 0 tsquery text
width	f--t 0 float8 box
width_bucket	f--t 0 int4 float8,float8,float8,int4;f--t 0 int4 anycompatible,anycompatiblearray;f--t 0 int4 numeric,numeric,numeric,int4
xid	f--t 0 xid xid8
xid8_larger	f--t 0 xid8 xid8,xid8
xid8_smaller	f--t 0 xid8 xid8,xid8
xid8cmp	f--t 0 int4 xid8,xid8
xid8eq	f--t 0 bool xid8,xid8
xid8ge	f--t 0 bool xid8,xid8
xid8gt	f--t 0 bool xid8,xid8
xid8in	f--t 0 xid8 cstring
xid8le	f--t 0 bool xid8,xid8
xid8lt	f--t 0 bool xid8,xid8
xid8ne	f--t 0 bool xid8,xid8
xid8out	f--t 0 cstring xid8
xid8send	f--t 0 bytea xid8
xideq	f--t 0 bool xid,xid
xideqint4	f--t 0 bool xid,int4
xidin	f--t 0 xid cstring
xidneq	f--t 0 bool xid,xid
xidneqint4	f--t 0 bool xid,int4
xidout	f--t 0 cstring xid
xidsend	f--t 0 bytea xid
xml	f--t 0 xml text
xml_in	f--t 0 xml cstring
xml_is_well_formed	f--t 0 bool text
xml_is_well_formed_content	f--t 0 bool text
xml_is_well_formed_document	f--t 0 bool text
xml_out	f--t 0 cstring xml
xml_send	f--t 0 bytea xml
xmlagg	a--- 0 xml xml
xmlcomment	f--t 0 xml text
xmlconcat2	f--- 0 xml xml,xml
xmlexists	f--t 0 bool text,xml
xmltext	f--t 0 xml text
xmlvalidate	f--t 0 bool xml,text
xpath	f--t 0 _xml text,xml,_text;f--t 0 _xml text,xml
xpath_exists	f--t 0 bool text,xml,_text;f--t 0 bool text,xml`;
