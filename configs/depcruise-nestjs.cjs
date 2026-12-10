/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-module-cycle',
      severity: 'error',
      comment:
        'Disallow circular service imports between NestJS modules under src/modules/',
      from: {
        path: '(^|/)src/modules/[^/]+/.*\\.service\\.ts$',
      },
      to: {
        circular: true,
        path: '(^|/)src/modules/',
        pathNot: [
          '(^|/)src/modules/[^/]+/(entities|enums|constants|guards|decorators|schemas|dto|interfaces)(/|$)',
          '\\.(spec|test)\\.ts$',
        ],
      },
    },
  ],
  options: {
    doNotFollow: {
      path: 'node_modules',
    },
    tsPreCompilationDeps: false,
    tsConfig: {
      fileName: 'tsconfig.json',
    },
  },
};
