import type { ESTree } from "meriyah";

/**
 * Finds the URL factory inside YouTube's obfuscated TV player.
 *
 * The player hides its string table behind a split call and its dispatch
 * functions behind xor-keyed lookups. A dispatcher is the function whose
 * lookups resolve — with the literal keys passed at one of its call sites —
 * to the strings "alr" and "yes": that is the URL builder the `n`
 * transform hangs off.
 */

type FnNode = ESTree.FunctionDeclaration | ESTree.FunctionExpression;

export interface UrlFactory {
  name: string;
  args: number[];
}

interface StringTable {
  name: string;
  values: string[];
}

interface Dispatcher {
  /** Parameter positions of the two xor keys. */
  keyPositions: [number, number];
  /** xor offsets the body adds to the key when indexing the table. */
  offsets: number[];
}

function walkTree(node: unknown, visit: (node: ESTree.Node) => void): void {
  if (!node || typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  if (typeof record.type !== "string") return;
  visit(node as ESTree.Node);
  for (const child of Object.values(record)) {
    if (Array.isArray(child)) {
      for (const item of child) walkTree(item, visit);
    } else {
      walkTree(child, visit);
    }
  }
}

function literalString(node: ESTree.Node | undefined): string | null {
  return node?.type === "Literal" && typeof node.value === "string"
    ? node.value
    : null;
}

function literalNumber(node: ESTree.Node | undefined): number | null {
  return node?.type === "Literal" && typeof node.value === "number"
    ? node.value
    : null;
}

/** Reads `var t = "a}b}c".split("}")` style declarations. */
function findStringTable(body: ESTree.Statement[]): StringTable | null {
  for (const statement of body) {
    if (statement.type !== "VariableDeclaration") continue;
    const declaration = statement.declarations[0];
    if (declaration?.id.type !== "Identifier") continue;
    const init = declaration.init;
    if (init?.type !== "CallExpression") continue;
    const callee = init.callee;
    if (callee.type !== "MemberExpression") continue;
    const source = literalString(callee.object);
    const separator = literalString(init.arguments[0]);
    if (source === null || separator === null) continue;
    return { name: declaration.id.name, values: source.split(separator) };
  }
  return null;
}

/** Collects named functions whose parameters are all plain identifiers. */
function collectNamedFunctions(body: ESTree.Statement[]): Map<string, FnNode> {
  const found = new Map<string, FnNode>();
  const consider = (name: string | undefined, node: FnNode) => {
    if (!name) return;
    if (node.params.length < 2) return;
    if (node.params.every((param) => param.type === "Identifier")) {
      found.set(name, node);
    }
  };
  for (const statement of body) {
    if (statement.type === "FunctionDeclaration") {
      consider(statement.id?.name, statement);
    } else if (statement.type === "VariableDeclaration") {
      for (const declaration of statement.declarations) {
        if (declaration.id.type === "Identifier" && declaration.init?.type === "FunctionExpression") {
          consider(declaration.id.name, declaration.init);
        }
      }
    } else if (
      statement.type === "ExpressionStatement" &&
      statement.expression.type === "AssignmentExpression" &&
      statement.expression.left.type === "Identifier" &&
      statement.expression.right.type === "FunctionExpression"
    ) {
      consider(statement.expression.left.name, statement.expression.right);
    }
  }
  return found;
}

/** Reads the `var h = a ^ b` head plus every `table[h ^ offset]` lookup. */
function readDispatcher(node: FnNode, tableName: string): Dispatcher | null {
  const head = node.body?.body[0];
  if (head?.type !== "VariableDeclaration") return null;
  const declaration = head.declarations[0];
  if (declaration?.id.type !== "Identifier") return null;
  const init = declaration.init;
  if (init?.type !== "BinaryExpression" || init.operator !== "^") return null;
  if (init.left.type !== "Identifier" || init.right.type !== "Identifier") return null;

  const paramNames = node.params.map((param) =>
    param.type === "Identifier" ? param.name : "",
  );
  const firstPosition = paramNames.indexOf(init.left.name);
  const secondPosition = paramNames.indexOf(init.right.name);
  if (firstPosition < 0 || secondPosition < 0) return null;

  const keyName = declaration.id.name;
  const offsets = new Set<number>();
  walkTree(node.body, (child) => {
    if (child.type !== "MemberExpression" || !child.computed) return;
    if (child.object.type !== "Identifier" || child.object.name !== tableName) return;
    const index = child.property;
    if (index.type !== "BinaryExpression" || index.operator !== "^") return;
    if (index.left.type !== "Identifier" || index.left.name !== keyName) return;
    const offset = literalNumber(index.right);
    if (offset !== null) offsets.add(offset);
  });
  return { keyPositions: [firstPosition, secondPosition], offsets: [...offsets] };
}

function numericArgs(
  args: ESTree.Node[],
  count: number,
): number[] | null {
  const literalArgs = args.slice(0, count);
  const numbers: number[] = [];
  for (const arg of literalArgs) {
    const value = literalNumber(arg);
    if (value === null) return null;
    numbers.push(value);
  }
  return numbers;
}

export function findUrlFactory(body: ESTree.Statement[]): UrlFactory | null {
  const table = findStringTable(body);
  if (!table) return null;

  const dispatchers = new Map<string, Dispatcher>();
  for (const [name, node] of collectNamedFunctions(body)) {
    const dispatcher = readDispatcher(node, table.name);
    if (dispatcher) dispatchers.set(name, dispatcher);
  }
  if (dispatchers.size === 0) return null;

  let answer: UrlFactory | null = null;
  walkTree({ type: "Program", body }, (node) => {
    if (answer || node.type !== "CallExpression") return;
    if (node.callee.type !== "Identifier") return;
    const dispatcher = dispatchers.get(node.callee.name);
    if (!dispatcher) return;

    const [firstPos, secondPos] = dispatcher.keyPositions;
    const firstKey = literalNumber(node.arguments[firstPos]);
    const secondKey = literalNumber(node.arguments[secondPos]);
    if (firstKey === null || secondKey === null) return;

    const combined = firstKey ^ secondKey;
    const resolved = dispatcher.offsets.map((offset) => table.values[combined ^ offset]);
    if (!resolved.includes("alr") || !resolved.includes("yes")) return;

    const needed = Math.max(firstPos, secondPos) + 1;
    const args = numericArgs(node.arguments, needed);
    if (!args) return;
    answer = { name: node.callee.name, args };
  });
  return answer;
}