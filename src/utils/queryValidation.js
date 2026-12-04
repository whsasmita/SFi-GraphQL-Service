import { GraphQLError, Kind } from 'graphql';

/**
 * GraphQL Query Depth & Field Complexity Limiter
 * Protects GraphDB SPARQL endpoint from deeply nested or abusive wide queries.
 */
export function createDepthAndComplexityRule({ maxDepth = 6, maxFields = 140 } = {}) {
  return function depthAndComplexityValidation(context) {
    const fragments = new Map();

    const doc = context.getDocument();
    for (const def of doc.definitions) {
      if (def.kind === Kind.FRAGMENT_DEFINITION) {
        fragments.set(def.name.value, def);
      }
    }

    function measureSelectionSet(selectionSet, depth, visitedFragments) {
      if (!selectionSet || !selectionSet.selections) {
        return { maxSeenDepth: depth, fieldCount: 0 };
      }

      let maxSeenDepth = depth;
      let fieldCount = 0;

      for (const selection of selectionSet.selections) {
        if (selection.kind === Kind.FIELD) {
          if (selection.name.value.startsWith('__')) continue;
          fieldCount += 1;
          if (selection.selectionSet) {
            const child = measureSelectionSet(
              selection.selectionSet,
              depth + 1,
              visitedFragments
            );
            fieldCount += child.fieldCount;
            if (child.maxSeenDepth > maxSeenDepth) {
              maxSeenDepth = child.maxSeenDepth;
            }
          }
        } else if (selection.kind === Kind.INLINE_FRAGMENT) {
          const child = measureSelectionSet(
            selection.selectionSet,
            depth,
            visitedFragments
          );
          fieldCount += child.fieldCount;
          if (child.maxSeenDepth > maxSeenDepth) {
            maxSeenDepth = child.maxSeenDepth;
          }
        } else if (selection.kind === Kind.FRAGMENT_SPREAD) {
          const fragName = selection.name.value;
          if (visitedFragments.has(fragName)) continue;
          const nextVisited = new Set(visitedFragments);
          nextVisited.add(fragName);
          const frag = fragments.get(fragName);
          if (frag) {
            const child = measureSelectionSet(
              frag.selectionSet,
              depth,
              nextVisited
            );
            fieldCount += child.fieldCount;
            if (child.maxSeenDepth > maxSeenDepth) {
              maxSeenDepth = child.maxSeenDepth;
            }
          }
        }
      }

      return { maxSeenDepth, fieldCount };
    }

    return {
      OperationDefinition(node) {
        const { maxSeenDepth, fieldCount } = measureSelectionSet(
          node.selectionSet,
          0,
          new Set()
        );

        if (maxSeenDepth > maxDepth) {
          context.reportError(
            new GraphQLError(
              `Query depth ${maxSeenDepth} exceeds maximum allowed depth of ${maxDepth}.`,
              { nodes: [node] }
            )
          );
        }

        if (fieldCount > maxFields) {
          context.reportError(
            new GraphQLError(
              `Query complexity (${fieldCount} fields) exceeds maximum allowed limit of ${maxFields}.`,
              { nodes: [node] }
            )
          );
        }
      },
    };
  };
}
