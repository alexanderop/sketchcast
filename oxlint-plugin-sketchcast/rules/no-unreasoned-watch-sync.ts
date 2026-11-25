import { defineRule, type ESTree } from "@oxlint/plugins";

const MESSAGE =
  "This watch only copies state into a ref, so the ref is one tick behind its source. Derive it with computed(), or say why it must be a watch: `// oxlint-disable-next-line sketchcast/no-unreasoned-watch-sync -- <why>`.";

const isRefAssignment = (node: ESTree.Node | null | undefined): boolean =>
  node?.type === "AssignmentExpression" &&
  node.operator === "=" &&
  node.left.type === "MemberExpression" &&
  !node.left.computed &&
  node.left.property.type === "Identifier" &&
  node.left.property.name === "value";

const onlyAssignsRefs = (callback: ESTree.Node | undefined): boolean => {
  if (callback?.type !== "ArrowFunctionExpression" && callback?.type !== "FunctionExpression") {
    return false;
  }
  if (callback.async) return false;
  const body = callback.body;
  if (body?.type !== "BlockStatement") return isRefAssignment(body);
  return (
    body.body.length > 0 &&
    body.body.every(
      (statement) =>
        statement.type === "ExpressionStatement" && isRefAssignment(statement.expression),
    )
  );
};

export default defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow a Vue watch whose callback only assigns refs: that state is derived and belongs in computed().",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (node.callee.type !== "Identifier") return;
        const callback =
          node.callee.name === "watch"
            ? node.arguments[1]
            : node.callee.name === "watchEffect"
              ? node.arguments[0]
              : undefined;
        if (onlyAssignsRefs(callback)) context.report({ node, message: MESSAGE });
      },
    };
  },
});
