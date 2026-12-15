import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const repositoryRoot = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig({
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
						{ name: 'parser', test: /[\\/]pg-parser[\\/]src[\\/]/ },
						{ name: 'pglite', test: /[\\/]node_modules[\\/]@electric-sql[\\/]/ },
						{ name: 'codemirror', test: /[\\/]node_modules[\\/](@codemirror|@lezer|@marijn|crelt|style-mod|w3c-keyname)[\\/]/ },
					],
				},
			},
		},
	},
});
