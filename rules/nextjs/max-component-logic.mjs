import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export const meta = {
  id: 'max-component-logic',
  description:
    'Keep React component preambles lean (<= 10 statements before return, no loops); extract logic into hooks/ or utils/',
};

const MAX_PREAMBLE_STATEMENTS = 10;

const LOOP_KINDS = new Set([
  ts.SyntaxKind.ForStatement,
  ts.SyntaxKind.ForOfStatement,
  ts.SyntaxKind.ForInStatement,
  ts.SyntaxKind.WhileStatement,
  ts.SyntaxKind.DoStatement,
]);

function isIgnoredComponentFile(file) {
  const norm = file.split(path.sep).join('/');
  return (
    !norm.endsWith('.tsx') ||
    norm.includes('/components/ui/') ||
    /\.(spec|test)\.tsx$/.test(norm)
  );
}

function getComponentEntries(sourceFile) {
  const entries = [];
  for (const stmt of sourceFile.statements) {
    if (
      ts.isFunctionDeclaration(stmt) &&
      stmt.name &&
      /^[A-Z]/.test(stmt.name.text) &&
      stmt.body
    ) {
      entries.push({ name: stmt.name.text, body: stmt.body, node: stmt });
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (
          ts.isIdentifier(decl.name) &&
          /^[A-Z]/.test(decl.name.text) &&
          decl.initializer &&
          (ts.isArrowFunction(decl.initializer) ||
            ts.isFunctionExpression(decl.initializer)) &&
          ts.isBlock(decl.initializer.body)
        ) {
          entries.push({
            name: decl.name.text,
            body: decl.initializer.body,
            node: decl,
          });
        }
      }
    }
  }
  return entries;
}

export function check({ files }) {
  const issues = [];
  for (const file of files) {
    if (isIgnoredComponentFile(file)) continue;
    const content = fs.readFileSync(file, 'utf8');
    const sourceFile = ts.createSourceFile(
      file,
      content,
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );

    for (const { name, body, node } of getComponentEntries(sourceFile)) {
      const statements = body.statements;
      let lastReturnIdx = -1;
      for (let i = statements.length - 1; i >= 0; i--) {
        if (ts.isReturnStatement(statements[i])) {
          lastReturnIdx = i;
          break;
        }
      }
      if (lastReturnIdx <= 0) continue;

      const preamble = statements.slice(0, lastReturnIdx);
      const loopStmt = preamble.find((stmt) => LOOP_KINDS.has(stmt.kind));
      if (loopStmt) {
        const line =
          sourceFile.getLineAndCharacterOfPosition(loopStmt.getStart(sourceFile))
            .line + 1;
        issues.push({
          file,
          line,
          rule: meta.id,
          message: `Move loop logic in ${name} out of the component into utils/ or hooks/`,
        });
      }

      if (preamble.length > MAX_PREAMBLE_STATEMENTS) {
        const line =
          sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile))
            .line + 1;
        issues.push({
          file,
          line,
          rule: meta.id,
          message: `${name} has ${preamble.length} statements before return (max ${MAX_PREAMBLE_STATEMENTS})`,
        });
      }
    }
  }
  return issues;
}
