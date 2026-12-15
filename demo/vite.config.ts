import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { grammarPage } from './grammar-page.ts';

const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
	plugins: [grammarPage()],
	resolve: {
		// The files of the package outside demo/ would get the CodeMirror packages of the root node_modules. Two copies of @codemirror/state break the editor.
		dedupe: ['@codemirror/state', '@codemirror/view', '@codemirror/autocomplete', '@codemirror/lint', '@codemirror/commands', '@codemirror/language'],
	},
	optimizeDeps: {
		// PGlite loads its .wasm and .data files relative to its own module, so it must not be prebundled.
		exclude: ['@electric-sql/pglite'],
	},
	server: {
		fs: { allow: [repositoryRoot] },
	},
	build: {
		target: 'es2022',
		// The parser chunk holds the generated grammar tables, so it is larger than the default limit.
		chunkSizeWarningLimit: 1500,
		rolldownOptions: {
			output: {
				codeSplitting: {
					groups: [
						// The trace loads when its tab opens, so its files stay out of the parser chunk.
						{ name: 'parser', test: /[\\/]pg-parser[\\/]src[\\/](?!core[\\/]trace\.ts|postgres[\\/]trace[\\/])/ },
						{ name: 'pglite', test: /[\\/]node_modules[\\/]@electric-sql[\\/]/ },
						{ name: 'codemirror', priority: 1, test: /[\\/]node_modules[\\/](@codemirror|@lezer|@marijn|crelt|style-mod|w3c-keyname)[\\/]/ },
					],
				},
			},
		},
	},
});
