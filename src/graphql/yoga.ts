import { createYoga } from "graphql-yoga";
import { makeExecutableSchema } from "@graphql-tools/schema";
import type { DbPool } from "../db/client.ts";
import { schemaSDL } from "./schema.ts";
import { createResolvers, type GraphQLContext } from "./resolvers.ts";

export function createGraphQLHandler(pool: DbPool) {
  const executableSchema = makeExecutableSchema({
    typeDefs: schemaSDL,
    resolvers: createResolvers(pool),
  });

  return createYoga<GraphQLContext>({
    schema: executableSchema,
    graphqlEndpoint: "/graphql",
    graphiql: {
      title: "TaskGraph GraphQL Explorer",
    },
    maskedErrors: false,
    context: () => ({ pool }),
  });
}
