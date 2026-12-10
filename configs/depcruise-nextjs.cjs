/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'layer-shared-isolation',
      severity: 'error',
      comment: 'shared may not import modules or features',
      from: { path: '(^|/)src/shared/' },
      to: { path: '(^|/)src/(modules|features)/' },
    },
    {
      name: 'layer-modules-no-features',
      severity: 'error',
      comment: 'modules may not import features',
      from: { path: '(^|/)src/modules/' },
      to: { path: '(^|/)src/features/' },
    },
    {
      name: 'layer-features-isolation',
      severity: 'error',
      comment: 'features may not import other features',
      from: { path: '(?:^|/)src/features/([^/]+)/' },
      to: {
        path: '(?:^|/)src/features/',
        pathNot: '(?:^|/)src/features/$1/',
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
