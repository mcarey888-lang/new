import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

// Execute the real screen's readiness-hook/empty-state ordering in React.
// Native presentation and provider IO are intentionally outside this fixture.
const source = readFileSync(new URL("../app/(tabs)/plan.tsx", import.meta.url), "utf8");
const ast = ts.createSourceFile("plan.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const screen = ast.statements.find(
  (node): node is ts.FunctionDeclaration =>
    ts.isFunctionDeclaration(node) && node.name?.text === "PlanScreenContent",
)!;
const relevant = screen.body!.statements.flatMap(node => {
  if (ts.isVariableStatement(node) &&
      node.declarationList.declarations.some(d => d.initializer &&
        ts.isCallExpression(d.initializer) && d.initializer.expression.getText(ast) === "useReadinessV2")) {
    return ["useReadinessV2();"];
  }
  if (ts.isIfStatement(node) &&
      ["!summitGoal", "trainingPlan.length === 0"].includes(node.expression.getText(ast))) {
    return [`if (${node.expression.getText(ast)}) return null;`];
  }
  return [];
});
const makeScreen = new Function("React", "useReadinessV2", `
  return function Screen({summitGoal, trainingPlan}) {
    React.useState(false);
    ${relevant.join("\n")}
    return React.createElement("ready");
  };
`);

describe("Plan hook order while switching shells", () => {
  it.each([
    ["goal cleared on expedition switch", { summitGoal: null, trainingPlan: [{}] }],
    ["training plan cleared on expedition switch", { summitGoal: {}, trainingPlan: [] }],
  ])("%s does not drop hooks, and training can reopen", async (_, empty) => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const readiness = vi.fn(() => React.useMemo(() => null, []));
    const Screen = makeScreen(React, readiness);
    let tree: ReactTestRenderer | undefined;
    try {
      await act(async () => { tree = create(React.createElement(Screen, { summitGoal: {}, trainingPlan: [{}] })); });
      await act(async () => { tree!.update(React.createElement(Screen, empty)); });
      expect(tree!.toJSON()).toBeNull();
      await act(async () => { tree!.update(React.createElement(Screen, { summitGoal: {}, trainingPlan: [{}] })); });
      expect(tree!.toJSON()).toMatchObject({ type: "ready" });
      expect(readiness).toHaveBeenCalledTimes(3);
    } finally {
      if (tree) await act(async () => tree!.unmount());
    }
  });
  it("includes the actual readiness call and both real early-return guards", () => {
    expect(relevant).toHaveLength(3);
  });
});
