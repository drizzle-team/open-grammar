import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
	resolve: {
		// The files of the package outside demo/ would get the CodeMirror packages of the root node_modules. Two copies of @codemirror/state break the editor.
		dedupe: [
			'@codemirror/state',
			'@codemirror/view',
			'@codemirror/autocomplete',
			'@codemirror/lint',
			'@codemirror/commands',
			'@codemirror/language',
		],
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
		// The chunks of the Postgres and MySQL dialects hold their generated grammar tables, and Postgres also PGlite, so they are larger than the default limit.
		chunkSizeWarningLimit: 2000,
		rolldownOptions: {
			output: {
				codeSplitting: {
					// Each dialect and the trace load when they are chosen, so the files of the library keep the chunks of their dynamic imports.
					groups: [
						{
							name: 'codemirror',
							priority: 1,
							test: /[\\/]node_modules[\\/](@codemirror|@lezer|@marijn|crelt|style-mod|w3c-keyname)[\\/]/,
						},
					],
				},
			},
		},
	},
});
