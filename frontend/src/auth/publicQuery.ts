import type { Query } from "@tanstack/react-query";

/**
 * Marks a query whose answer does not depend on who is asking — the
 * participant-facing session reads. These survive a change of principal: a
 * player on the public play screen must not lose the question in front of
 * them because a token expired somewhere. Unmarked queries are dropped, so
 * forgetting the marker costs a refetch and never leaks another user's data.
 */
export const publicQueryMeta = { isPublic: true } as const;

export function isUserSpecific(query: Query): boolean {
  return query.meta?.isPublic !== true;
}
