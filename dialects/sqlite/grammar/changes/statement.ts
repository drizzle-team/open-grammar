import { choice, optional, replaceRule, sequence } from '../../../../generator/rules.ts';
import { cmdlist, cmdx, explain, input } from '../sqlite.ts';

/**
 * The parse reads one statement without its terminator, because the splitter finds the statements of a text and keeps
 * each terminator apart from the tree of its statement. parse.y reads a list of statements, each with its `;`
 * (`ecmd ::= cmdx SEMI`). The start rule therefore reads one statement, which can also be empty. The rules `cmdlist`
 * and `ecmd` are then unused, and the build removes them.
 */
export const oneStatement = replaceRule(input, {
	expected: cmdlist,
	replacement: optional(choice(cmdx, sequence(explain, cmdx))),
});
