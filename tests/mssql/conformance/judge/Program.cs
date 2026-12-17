// The judge of SQL Server text. It reads one JSON request on each line of
// stdin and writes one JSON answer on each line of stdout, in the same order.
// tests/mssql/conformance/README.md describes the requests and the answers.

using System.Collections;
using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;
using Microsoft.SqlServer.TransactSql.ScriptDom;

var output = new StreamWriter(Console.OpenStandardOutput(), new System.Text.UTF8Encoding(false)) { AutoFlush = false };
var server = new Server(Environment.GetEnvironmentVariable("MSSQL_CONNECTION"));
string? line;
while ((line = Console.In.ReadLine()) != null)
{
	JsonObject answer;
	try
	{
		answer = Judge.Answer(JsonNode.Parse(line)!.AsObject(), server);
	}
	catch (Exception exception)
	{
		var number = exception is SqlException sqlException ? $"{sqlException.Number} " : "";
		answer = new JsonObject { ["failure"] = $"{exception.GetType().Name}: {number}{exception.Message}" };
	}
	output.WriteLine(answer.ToJsonString());
	output.Flush();
}

static class Judge
{
	public static readonly string[] Parsers = ["130", "140", "150", "160", "170", "180", "170 azure", "180 azure"];

	public static JsonObject Answer(JsonObject request, Server server)
	{
		var command = (string?)request["command"] ?? "parse";
		var sql = (string?)request["sql"] ?? "";
		var isQuotedIdentifier = (bool?)request["quotedIdentifier"] ?? true;
		switch (command)
		{
			case "parse":
			{
				var parsers = request["parsers"]?.AsArray().Select(node => (string)node!).ToArray() ?? Parsers;
				var withTree = (bool?)request["tree"] ?? false;
				var answers = new JsonObject();
				foreach (var parser in parsers) answers[parser] = Parse(Create(parser, isQuotedIdentifier), sql, withTree);
				return new JsonObject { ["answers"] = answers };
			}
			case "expression":
			{
				var parser = Create((string?)request["parser"] ?? "170", isQuotedIdentifier);
				var isBoolean = (string?)request["kind"] == "boolean";
				IList<ParseError> errors;
				TSqlFragment? fragment = isBoolean ? parser.ParseBooleanExpression(new StringReader(sql), out errors) : parser.ParseExpression(new StringReader(sql), out errors);
				if (errors.Count > 0) return new JsonObject { ["accepted"] = false, ["errors"] = Errors(errors) };
				return new JsonObject { ["accepted"] = true, ["tree"] = Tree.Of(fragment!) };
			}
			case "batches":
			{
				// The lexer of the newest parser finds GO, so a text that does not parse still splits.
				var tokens = Create("180", isQuotedIdentifier).GetTokenStream(new StringReader(sql), out var errors);
				var goTokens = new JsonArray();
				foreach (var token in tokens.Where(token => token.TokenType == TSqlTokenType.Go)) goTokens.Add(new JsonArray(token.Offset, token.Offset + token.Text.Length));
				return new JsonObject { ["go"] = goTokens, ["errors"] = Errors(errors) };
			}
			case "catalog":
				return Catalog();
			case "server":
				return server.Run(sql, isQuotedIdentifier, (string?)request["mode"] ?? "parseonly");
			case "query":
				return server.Query(sql);
			default:
				throw new ArgumentException($"The command {command} is unknown.");
		}
	}

	static TSqlParser Create(string parser, bool isQuotedIdentifier) => parser switch
	{
		"130" => new TSql130Parser(isQuotedIdentifier, SqlEngineType.Standalone),
		"140" => new TSql140Parser(isQuotedIdentifier, SqlEngineType.Standalone),
		"150" => new TSql150Parser(isQuotedIdentifier, SqlEngineType.Standalone),
		"160" => new TSql160Parser(isQuotedIdentifier, SqlEngineType.Standalone),
		"170" => new TSql170Parser(isQuotedIdentifier, SqlEngineType.Standalone),
		"180" => new TSql180Parser(isQuotedIdentifier, SqlEngineType.Standalone),
		"170 azure" => new TSql170Parser(isQuotedIdentifier, SqlEngineType.SqlAzure),
		"180 azure" => new TSql180Parser(isQuotedIdentifier, SqlEngineType.SqlAzure),
		_ => throw new ArgumentException($"The parser {parser} is unknown."),
	};

	static JsonArray Errors(IEnumerable<ParseError> errors)
	{
		var list = new JsonArray();
		foreach (var error in errors)
			list.Add(new JsonObject { ["number"] = error.Number, ["message"] = error.Message, ["offset"] = error.Offset, ["line"] = error.Line, ["column"] = error.Column });
		return list;
	}

	static JsonObject Parse(TSqlParser parser, string sql, bool withTree)
	{
		var fragment = parser.Parse(new StringReader(sql), out var errors);
		if (errors.Count > 0) return new JsonObject { ["accepted"] = false, ["errors"] = Errors(errors) };
		var script = (TSqlScript)fragment;
		var batches = new JsonArray();
		foreach (var batch in script.Batches)
		{
			var statements = new JsonArray();
			foreach (var statement in batch.Statements)
				statements.Add(new JsonObject { ["type"] = statement.GetType().Name, ["start"] = statement.StartOffset, ["end"] = statement.StartOffset + statement.FragmentLength });
			batches.Add(new JsonObject { ["start"] = batch.StartOffset, ["end"] = batch.StartOffset + batch.FragmentLength, ["statements"] = statements });
		}
		var answer = new JsonObject { ["accepted"] = true, ["batches"] = batches };
		if (withTree) answer["tree"] = Tree.Of(script);
		return answer;
	}

	// The names of the enums that list hints, SET options and token types, by reflection over the package.
	static JsonObject Catalog()
	{
		var assembly = typeof(TSqlParser).Assembly;
		var enums = new JsonObject();
		foreach (var name in new[] { "TableHintKind", "OptimizerHintKind", "SetOptions", "GeneralSetCommandType", "SetOffsets", "SqlDataTypeOption", "TSqlTokenType" })
		{
			var type = assembly.GetType($"Microsoft.SqlServer.TransactSql.ScriptDom.{name}") ?? throw new ArgumentException($"The enum {name} is missing.");
			enums[name] = new JsonArray(Enum.GetNames(type).Select(value => (JsonNode)value).ToArray());
		}
		var statements = assembly.GetExportedTypes().Where(type => type.IsSubclassOf(typeof(TSqlStatement)) && !type.IsAbstract).Select(type => type.Name).Order(StringComparer.Ordinal);
		return new JsonObject
		{
			["version"] = assembly.GetName().Version!.ToString(),
			["informationalVersion"] = assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion,
			["enums"] = enums,
			["statements"] = new JsonArray(statements.Select(name => (JsonNode)name).ToArray()),
		};
	}
}

static class Tree
{
	static readonly Dictionary<Type, PropertyInfo[]> properties = [];

	// A node is its type, its range and its own properties. The properties of TSqlFragment itself are positions and tokens.
	// "enums" names the properties whose value is the name of an enum value; a flags value joins its names with ", ".
	public static JsonNode Of(TSqlFragment fragment)
	{
		var node = new JsonObject { ["type"] = fragment.GetType().Name, ["start"] = fragment.StartOffset, ["end"] = fragment.StartOffset + fragment.FragmentLength };
		var enums = new JsonArray();
		foreach (var property in PropertiesOf(fragment.GetType()))
		{
			var raw = property.GetValue(fragment);
			var value = Value(raw);
			if (value == null) continue;
			node[property.Name] = value;
			if (raw is Enum) enums.Add(property.Name);
		}
		if (enums.Count > 0) node["enums"] = enums;
		return node;
	}

	static PropertyInfo[] PropertiesOf(Type type)
	{
		if (!properties.TryGetValue(type, out var list))
		{
			list = type.GetProperties(BindingFlags.Public | BindingFlags.Instance).Where(property => property.DeclaringType != typeof(TSqlFragment) && property.GetIndexParameters().Length == 0).OrderBy(property => property.Name, StringComparer.Ordinal).ToArray();
			properties[type] = list;
		}
		return list;
	}

	static JsonNode? Value(object? value) => value switch
	{
		null => null,
		TSqlFragment fragment => Of(fragment),
		string text => text,
		bool flag => flag ? true : null,
		Enum item => item.ToString(),
		int number => number,
		IEnumerable items => ListOf(items),
		_ => value.ToString(),
	};

	static JsonNode? ListOf(IEnumerable items)
	{
		var list = new JsonArray();
		foreach (var item in items) list.Add(Value(item));
		return list.Count == 0 ? null : list;
	}
}

// The real server. Each batch runs under SET PARSEONLY ON or SET NOEXEC ON, so
// the server parses or compiles it and runs nothing.
class Server(string? connectionString)
{
	SqlConnection? connection;

	static readonly Regex sessionSwitch = new("PARSEONLY|NOEXEC", RegexOptions.IgnoreCase);

	SqlConnection Open()
	{
		if (connection is { State: System.Data.ConnectionState.Open }) return connection;
		connection?.Dispose();
		connection = new SqlConnection(connectionString ?? throw new InvalidOperationException("MSSQL_CONNECTION is not set."));
		connection.Open();
		return connection;
	}

	void Execute(string sql)
	{
		using var command = new SqlCommand(sql, Open()) { CommandTimeout = 60 };
		command.ExecuteNonQuery();
	}

	public JsonObject Run(string sql, bool isQuotedIdentifier, string mode)
	{
		// A batch that switches PARSEONLY or NOEXEC off would run the statements after the switch.
		if (sessionSwitch.IsMatch(sql)) return new JsonObject { ["skipped"] = "The text names PARSEONLY or NOEXEC." };
		var option = mode switch { "parseonly" => "PARSEONLY", "noexec" => "NOEXEC", _ => throw new ArgumentException($"The mode {mode} is unknown.") };
		Execute("SET PARSEONLY OFF");
		Execute("SET NOEXEC OFF");
		Execute(isQuotedIdentifier ? "SET QUOTED_IDENTIFIER ON" : "SET QUOTED_IDENTIFIER OFF");
		Execute($"SET {option} ON");
		var errors = new JsonArray();
		try
		{
			using var command = new SqlCommand(sql, Open()) { CommandTimeout = 60 };
			using var reader = command.ExecuteReader();
			do { while (reader.Read()) { } } while (reader.NextResult());
		}
		catch (SqlException exception)
		{
			foreach (SqlError error in exception.Errors)
				if (error.Class > 10) errors.Add(new JsonObject { ["number"] = error.Number, ["class"] = (int)error.Class, ["state"] = (int)error.State, ["line"] = error.LineNumber, ["message"] = error.Message });
			if (exception.Class >= 20) connection = null;
		}
		finally
		{
			if (connection is { State: System.Data.ConnectionState.Open })
			{
				Execute($"SET {option} OFF");
				Execute("SET QUOTED_IDENTIFIER ON");
			}
		}
		return errors.Count == 0 ? new JsonObject { ["accepted"] = true } : new JsonObject { ["accepted"] = false, ["errors"] = errors };
	}

	public JsonObject Query(string sql)
	{
		Execute("SET PARSEONLY OFF");
		Execute("SET NOEXEC OFF");
		Execute("SET QUOTED_IDENTIFIER ON");
		using var command = new SqlCommand(sql, Open()) { CommandTimeout = 120 };
		using var reader = command.ExecuteReader();
		var rows = new JsonArray();
		while (reader.Read())
		{
			var row = new JsonArray();
			for (var index = 0; index < reader.FieldCount; index++) row.Add(reader.IsDBNull(index) ? null : JsonValue.Create(Convert.ToString(reader.GetValue(index), System.Globalization.CultureInfo.InvariantCulture)));
			rows.Add(row);
		}
		return new JsonObject { ["rows"] = rows };
	}
}
