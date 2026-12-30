// The MariaDB servers that decide what is valid: one official image for each long-term release that MariaDB maintains
// and for the newest stable release. tests/mysql/conformance/servers.ts starts their containers.

import type { Server } from '../../mysql/conformance/servers.ts';

export const servers: readonly Server[] = [
	{
		version: '10.11.20',
		image: 'mariadb:10.11.20@sha256:c337adf7a93246ddfda55015e45c8c7a0c7cb04674e4fcde7f8c471dd4f1cf71',
	},
	{
		version: '11.4.14',
		image: 'mariadb:11.4.14@sha256:a106fece95d9c406df814614fb6c7922df0687a04b38810c794223e12758eca0',
	},
	{
		version: '11.8.10',
		image: 'mariadb:11.8.10@sha256:2b25eed044d8a905fc485627cd479a424b44561ae5f5a39b63cc3e89edbb20d8',
	},
	{
		version: '12.3.4',
		image: 'mariadb:12.3.4@sha256:b34e1f2b9d369e43e98f3345357ad009bbbe05ccba97c83f1ee616b6f614d021',
	},
	{
		version: '13.1.2',
		image: 'mariadb:13.1.2@sha256:396c449ce655b679f6abca2ecbcf7c2dfe1df233b3f22d83f2db17d5fcd1006c',
	},
];
