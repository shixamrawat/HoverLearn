import type { Node } from '@babel/types';
import type { Meaning } from './meaningTypes';

// Local only. Never serialize AST nodes or values from the binding index.
export interface Origin {
  imported?: string;
  value?: Node | null;
  parameterOf?: Node;
  annotation?: Node;
}

export function framework(module: string, name = 'default') {
  if (module !== 'express' && module !== 'mongoose') return;
  return name === 'default' ? module : module + '.' + name;
}

function member(node: Node) {
  if (
    (node.type === 'MemberExpression' || node.type === 'OptionalMemberExpression') &&
    !node.computed &&
    node.property.type === 'Identifier'
  )
    return { owner: node.object, name: node.property.name };
}

function pathType(node: Node) {
  if (node.type !== 'ObjectExpression') return;
  for (const p of node.properties) {
    if (
      p.type === 'ObjectProperty' &&
      !p.computed &&
      p.key.type === 'Identifier' &&
      p.key.name === 'type' &&
      p.value.type !== 'ObjectExpression'
    )
      return p.value;
  }
}

export function meaningFor(
  symbol: string,
  role: string,
  path: Node[],
  lookup: (name: string, at: Node) => Origin | undefined,
  prototypes: ReadonlySet<string>,
): Meaning | undefined {
  // Follow only short, recognized receiver chains. Stop on cycles and unknown factories.
  function origin(node: Node, depth = 0): string | undefined {
    if (depth > 10) return;
    const resolve = (value: Node) => origin(value, depth + 1);
    if (node.type === 'Identifier') {
      const binding = lookup(node.name, node);
      if (binding?.imported) return binding.imported;
      if (binding?.annotation?.type === 'TSStringKeyword') return 'string';
      if (binding?.annotation?.type === 'TSArrayType') return 'array';
      return binding?.value ? resolve(binding.value) : undefined;
    }
    if (node.type === 'StringLiteral' || node.type === 'TemplateLiteral') return 'string';
    if (node.type === 'ArrayExpression') return 'array';
    const property = member(node);
    if (property) {
      const base = resolve(property.owner);
      if (base === 'mongoose' || base === 'express') return base + '.' + property.name;
    }
    if (
      node.type === 'CallExpression' ||
      node.type === 'OptionalCallExpression' ||
      node.type === 'NewExpression'
    ) {
      const factory = resolve(node.callee);
      if (factory === 'express' || factory === 'express.Router') return 'router';
      if (factory === 'mongoose.model') return 'model';
      const method = member(node.callee);
      if (method) {
        const owner = resolve(method.owner);
        if (
          owner === 'model' &&
          /^(find|findOne|findById|findOneAndUpdate|findByIdAndUpdate)$/.test(method.name)
        )
          return 'query';
        if (owner === 'query' && /^(lean|limit|skip|sort|select|where|populate)$/.test(method.name))
          return 'query';
      }
    }
  }
  const [target, parent] = path;
  if (role === 'object property' && parent?.type === 'ObjectProperty' && !parent.computed) {
    const fallback = /^(trim|timestamps)$/.test(symbol) ? 'property' : undefined;
    const index = path.findIndex(
      (n) =>
        n.type !== 'ObjectExpression' &&
        n.type !== 'ObjectProperty' &&
        n.type !== 'ArrayExpression' &&
        n !== target,
    );
    const schema = path[index];
    if (
      !schema ||
      (schema.type !== 'NewExpression' && schema.type !== 'CallExpression') ||
      origin(schema.callee) !== 'mongoose.Schema'
    )
      return fallback;
    const root = path[index - 1];
    if (root === schema.arguments[1] && root === path[2])
      return symbol === 'trim' ? 'property' : 'schema option';
    if (root !== schema.arguments[0]) return fallback;
    const container = path[2];
    if (container?.type !== 'ObjectExpression') return fallback;
    // Objects below path options (for instance default values) are ordinary data.
    if (path.slice(3, index - 1).some(pathType)) return 'property';
    const type = container !== root ? pathType(container) : undefined;
    if (type) {
      if (symbol === 'timestamps') return 'property';
      if (
        symbol === 'trim' &&
        (type.type !== 'Identifier' || type.name !== 'String' || lookup('String', type))
      )
        return 'property';
      return 'schema option';
    }
    return 'schema field';
  }
  if (symbol === 'Map' && parent?.type === 'NewExpression' && parent.callee === target)
    return lookup(symbol, target) ? 'constructor' : 'map constructor';
  if (role !== 'method or function call' || !/^(trim|map|next|populate)$/.test(symbol)) return;
  const receiver = parent && member(parent);
  if (receiver) {
    const owner = origin(receiver.owner);
    if (symbol === 'trim' && owner === 'string' && !prototypes.has('String')) return 'string trim';
    if (symbol === 'map' && owner === 'array' && !prototypes.has('Array')) return 'array map';
    if (symbol === 'populate' && (owner === 'model' || owner === 'query'))
      return 'mongoose populate';
  }
  if (symbol === 'next' && parent?.type === 'CallExpression' && parent.callee === target) {
    const binding = lookup(symbol, target);
    const type = binding?.annotation;
    if (
      type?.type === 'TSTypeReference' &&
      type.typeName.type === 'Identifier' &&
      origin(type.typeName) === 'express.NextFunction'
    )
      return 'express next';
    const handler = binding?.parameterOf;
    if (
      handler &&
      (handler.type === 'ArrowFunctionExpression' || handler.type === 'FunctionExpression')
    ) {
      const param = handler.params.at(-1);
      const registration = path[path.indexOf(handler) + 1];
      if (
        param?.type === 'Identifier' &&
        param.name === symbol &&
        [3, 4].includes(handler.params.length) &&
        registration?.type === 'CallExpression' &&
        registration.arguments.includes(handler)
      ) {
        const method = member(registration.callee);
        if (
          method &&
          /^(use|get|post|delete|put|patch|all|head|options)$/.test(method.name) &&
          origin(method.owner) === 'router'
        )
          return 'express next';
      }
    }
  }
  return 'unresolved call';
}
