import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export const meta = {
  id: 'no-wrapper-function',
  description:
    'Remove pass-through wrapper functions that only forward arguments directly to another function; call the target function directly',
};

function isIgnoredFile(file) {
  const norm = file.split(path.sep).join('/');
  return (
    !/\.(ts|tsx)$/.test(norm) ||
    norm.includes('/components/ui/') ||
    norm.includes('/test/') ||
    norm.includes('/tests/') ||
    /\.(spec|test)\.(ts|tsx)$/.test(norm)
  );
}

function unwrapSingleBodyExpr(body) {
  if (!body) return null;
  let expr = null;
  if (!ts.isBlock(body)) {
    expr = body;
  } else if (body.statements.length === 1) {
    const stmt = body.statements[0];
    if (ts.isReturnStatement(stmt) && stmt.expression) {
      expr = stmt.expression;
    } else if (ts.isExpressionStatement(stmt)) {
      expr = stmt.expression;
    }
  }
  while (expr && (ts.isParenthesizedExpression(expr) || ts.isAwaitExpression(expr))) {
    expr = expr.expression;
  }
  return expr;
}

function getForwardedCalleeName(fn) {
  const expr = unwrapSingleBodyExpr(fn.body);
  if (!expr || !ts.isCallExpression(expr)) return null;
  if (!ts.isIdentifier(expr.expression)) return null;
  if (expr.typeArguments && expr.typeArguments.length > 0) return null;

  const params = fn.parameters;
  if (params.length === 0 || params.some((p) => !ts.isIdentifier(p.name))) return null;
  if (expr.arguments.length !== params.length) return null;

  for (let i = 0; i < params.length; i++) {
    const arg = expr.arguments[i];
    const param = params[i];
    const paramName = param.name.text;
    if (ts.isSpreadElement(arg)) {
      if (
        !param.dotDotDotToken ||
        !ts.isIdentifier(arg.expression) ||
        arg.expression.text !== paramName
      ) {
        return null;
      }
    } else if (param.dotDotDotToken || !ts.isIdentifier(arg) || arg.text !== paramName) {
      return null;
    }
  }

  return expr.expression.text;
}

export function check({ files }) {
  const issues = [];

  for (const file of files) {
    if (isIgnoredFile(file)) continue;
    const content = fs.readFileSync(file, 'utf8');
    const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
    const sourceFile = ts.createSourceFile(file, content, ts.ScriptTarget.Latest, true, kind);

    function inspect(fn, name, anchorNode) {
      const target = getForwardedCalleeName(fn);
      if (!target || target === name) return;
      const line = sourceFile.getLineAndCharacterOfPosition(anchorNode.getStart(sourceFile)).line + 1;
      issues.push({
        file,
        line,
        rule: meta.id,
        message: `\`${name}\` only wraps \`${target}\`; call \`${target}\` directly`,
      });
    }

    function visit(node) {
      if (ts.isFunctionDeclaration(node) && node.name && node.body) {
        inspect(node, node.name.text, node);
      } else if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.initializer &&
        (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
      ) {
        inspect(node.initializer, node.name.text, node);
      }
      ts.forEachChild(node, visit);
    }

    visit(sourceFile);
  }

  return issues;
}
