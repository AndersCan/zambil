import ts from "typescript";

const diskModules = new Set(["fs", "fs/promises", "os", "child_process"]);

/** Returns the modules that a test file's text reaches on the disk or in a process, one entry per import. */
export function diskUse(text: string): string[] {
  const found: string[] = [];
  for (const specifier of moduleSpecifiers(text)) {
    if (isDiskModule(specifier) || isWriteTestRepo(specifier)) {
      found.push(specifier);
    }
  }
  return found;
}

/** Returns true for a unit test: a `.test.ts` file that is not end-to-end. */
export function isUnitTestPath(path: string): boolean {
  if (!path.endsWith(".test.ts") || path.endsWith(".e2e.test.ts")) {
    return false;
  }
  return !path.split("/").includes("e2e");
}

/**
 * The module specifiers of a file's value imports and re-exports, `import x = require("…")` statements,
 * and `require("…")` and `import("…")` calls, in source order. Type-only forms are skipped.
 */
function moduleSpecifiers(text: string): string[] {
  const sourceFile = ts.createSourceFile(
    "unit-test.ts",
    text,
    ts.ScriptTarget.Latest,
    false,
    ts.ScriptKind.TS,
  );
  const specifiers: string[] = [];
  collectSpecifiers(sourceFile, { specifiers });
  return specifiers;
}

interface CollectSpecifiersOptions {
  specifiers: string[];
}

/** Appends the module specifiers of `node` and of its descendants to `options.specifiers`, in source order. */
function collectSpecifiers(node: ts.Node, options: CollectSpecifiersOptions): void {
  const specifier = moduleSpecifierOf(node);
  if (specifier !== undefined) {
    options.specifiers.push(specifier);
  }
  ts.forEachChild(node, (child) => collectSpecifiers(child, options));
}

/** The module specifier that a node names, or undefined when the node names none or is type-only. */
function moduleSpecifierOf(node: ts.Node): string | undefined {
  if (ts.isImportDeclaration(node)) {
    const isTypeOnly = node.importClause?.isTypeOnly === true;
    return isTypeOnly ? undefined : literalText(node.moduleSpecifier);
  }
  if (ts.isExportDeclaration(node)) {
    return node.isTypeOnly ? undefined : literalText(node.moduleSpecifier);
  }
  if (ts.isImportEqualsDeclaration(node)) {
    const reference = node.moduleReference;
    if (node.isTypeOnly || !ts.isExternalModuleReference(reference)) {
      return undefined;
    }
    return literalText(reference.expression);
  }
  if (ts.isCallExpression(node)) {
    const callee = node.expression;
    const isRequire =
      (ts.isIdentifier(callee) && callee.text === "require") ||
      (ts.isPropertyAccessExpression(callee) && callee.name.text === "require");
    const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
    const isModuleCall = isRequire || isDynamicImport;
    return isModuleCall ? literalText(node.arguments[0]) : undefined;
  }
  return undefined;
}

/** The text of a string literal or a template without substitutions, or undefined for any other expression. */
function literalText(node: ts.Node | undefined): string | undefined {
  return node && ts.isStringLiteralLike(node) ? node.text : undefined;
}

function isDiskModule(specifier: string): boolean {
  return diskModules.has(specifier.replace(/^node:/, ""));
}

function isWriteTestRepo(specifier: string): boolean {
  return specifier === "@zambil/core/write-test-repo" || /write-test-repo(\.ts)?$/.test(specifier);
}
