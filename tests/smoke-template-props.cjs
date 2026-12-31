// Type-checks `template-props.types.ts` against the built declarations of
// @pollar/react and @pollar/react-native: a prop added to a template an app can
// render itself stays optional.
//
// Run with `node tests/smoke-template-props.cjs` after `npm run build`.
const assert = require('node:assert/strict');
const path = require('node:path');
const ts = require('typescript');

const program = ts.createProgram([path.join(__dirname, 'template-props.types.ts')], {
  noEmit: true,
  strict: true,
  exactOptionalPropertyTypes: true,
  skipLibCheck: true,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  target: ts.ScriptTarget.ES2020,
});
const diagnostics = ts.getPreEmitDiagnostics(program);
assert.equal(
  diagnostics.length,
  0,
  ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCurrentDirectory: () => process.cwd(),
    getCanonicalFileName: (file) => file,
    getNewLine: () => '\n',
  }),
);
console.log('Template props: the custody move template takes no waiting prop, on web and React Native, passed.');
