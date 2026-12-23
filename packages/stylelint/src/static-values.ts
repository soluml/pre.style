import { parseSync } from 'oxc-parser';

// A `${…}` whose value never changes: a literal, or a name only ever
// declared as a `const` holding one (`constant`), or a value imported from
// another module (`import`), which is usually a constant such as a design
// token.
export type StaticKind = 'constant' | 'import';

type Node = { type: string; [key: string]: unknown };

// How a name is declared: a `const` holding a literal, an import, or
// anything else (a parameter, a `let`, a destructured `const`, a function).
type Declaration = 'literal' | 'import' | 'other';

// Every declaration of each name in a module, in any scope. A name is only
// treated as a constant or an import when every declaration agrees, so a
// parameter or local with the same name is never mistaken for one, without
// resolving scopes.
export type Declarations = Map<string, Declaration[]>;

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && typeof (value as Node).type === 'string';

// Parentheses and TypeScript's type-only wrappers don't change a value.
function unwrap(node: Node): Node {
  let current = node;
  while (
    current.type === 'ParenthesizedExpression' ||
    current.type === 'TSAsExpression' ||
    current.type === 'TSSatisfiesExpression' ||
    current.type === 'TSNonNullExpression' ||
    current.type === 'TSTypeAssertion' ||
    current.type === 'ChainExpression'
  )
    current = current.expression as Node;
  return current;
}

// A string or number written in the code: `'red'`, `12`, `-1.5`, or a
// template literal without expressions.
function isLiteral(value: unknown): boolean {
  if (!isNode(value)) return false;
  const node = unwrap(value);
  if (node.type === 'Literal')
    return typeof node.value === 'string' || typeof node.value === 'number';
  if (node.type === 'TemplateLiteral') return (node.expressions as unknown[]).length === 0;
  if (node.type === 'UnaryExpression' && (node.operator === '-' || node.operator === '+')) {
    const argument = unwrap(node.argument as Node);
    return argument.type === 'Literal' && typeof argument.value === 'number';
  }
  return false;
}

// The names a binding pattern declares.
function patternNames(pattern: unknown, names: string[] = []): string[] {
  if (!isNode(pattern)) return names;
  switch (pattern.type) {
    case 'Identifier':
      names.push(pattern.name as string);
      break;
    case 'ObjectPattern':
      for (const property of pattern.properties as Node[])
        patternNames(property.type === 'RestElement' ? property.argument : property.value, names);
      break;
    case 'ArrayPattern':
      for (const element of pattern.elements as unknown[]) patternNames(element, names);
      break;
    case 'AssignmentPattern':
      patternNames(pattern.left, names);
      break;
    case 'RestElement':
      patternNames(pattern.argument, names);
      break;
    case 'TSParameterProperty':
      patternNames(pattern.parameter, names);
      break;
  }
  return names;
}

// Collects every declaration in a module.
export function declarations(file: string, code: string): Declarations {
  const found: Declarations = new Map();
  const add = (name: string, how: Declaration) => {
    const list = found.get(name);
    if (list === undefined) found.set(name, [how]);
    else list.push(how);
  };
  const others = (pattern: unknown) => {
    for (const name of patternNames(pattern)) add(name, 'other');
  };

  const visit = (node: Node) => {
    switch (node.type) {
      case 'ImportDeclaration':
        if (node.importKind === 'type') return;
        for (const specifier of node.specifiers as Node[])
          if (specifier.importKind !== 'type')
            add((specifier.local as Node).name as string, 'import');
        return;
      case 'TSImportEqualsDeclaration':
        others(node.id);
        break;
      case 'VariableDeclaration':
        for (const declarator of node.declarations as Node[]) {
          const id = declarator.id as Node;
          if (node.kind === 'const' && id.type === 'Identifier' && isLiteral(declarator.init))
            add(id.name as string, 'literal');
          else others(id);
        }
        break;
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        others(node.id);
        for (const param of node.params as unknown[]) others(param);
        break;
      case 'ClassDeclaration':
      case 'ClassExpression':
      case 'TSEnumDeclaration':
      case 'TSModuleDeclaration':
        others(node.id);
        break;
      case 'CatchClause':
        others(node.param);
        break;
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (isNode(child)) visit(child);
      } else if (isNode(value)) visit(value);
    }
  };

  const { program } = parseSync(file, code);
  visit(program as unknown as Node);
  return found;
}

function nameKind(name: string, found: Declarations): StaticKind | null {
  const list = found.get(name);
  if (list === undefined) return null;
  if (list.every((how) => how === 'literal')) return 'constant';
  if (list.length === 1 && list[0] === 'import') return 'import';
  return null;
}

// Whether a `${…}`'s expression never changes, and why. A member chain
// (`tokens.color.red`, `tokens['red']`) counts as imported when it starts
// at an import and every key is written in the code; `sizes[size]` can
// change with `size`.
export function staticKind(expression: string, found: Declarations): StaticKind | null {
  // On its own line, so a trailing `//` comment can't hide the `)`.
  const { program, errors } = parseSync('expression.ts', `(${expression}\n);`);
  if (errors.length > 0) return null;
  const statement = program.body[0] as unknown as Node | undefined;
  if (statement?.type !== 'ExpressionStatement') return null;
  const node = unwrap(statement.expression as Node);
  if (isLiteral(node)) return 'constant';
  if (node.type === 'Identifier') return nameKind(node.name as string, found);
  if (node.type !== 'MemberExpression') return null;
  let object: Node = node;
  while (object.type === 'MemberExpression') {
    if (object.computed && !isLiteral(object.property)) return null;
    object = unwrap(object.object as Node);
  }
  if (object.type !== 'Identifier') return null;
  return nameKind(object.name as string, found) === 'import' ? 'import' : null;
}
