// Ambient declaration for side-effect CSS imports (e.g. `import './Foo.css'`).
// tsup collects them into `dist/index.css`; TypeScript 6.0 errors (TS2882) on
// side-effect imports of modules with no declaration, so they are declared here.
declare module '*.css';
