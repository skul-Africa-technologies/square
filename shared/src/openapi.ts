import { z } from "zod";
import * as schemas from "./schemas";

export function getSharedOpenApiSchemas(): Record<string, Record<string, unknown>> {
  return Object.fromEntries(
    Object.entries(schemas as Record<string, unknown>)
      .flatMap(([name, schema]) =>
        name.endsWith("Schema") && schema instanceof z.ZodType ? [[name, schema] as const] : [],
      )
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, schema]) => {
        const jsonSchema = z.toJSONSchema(schema, { unrepresentable: "any" });
        const { $schema: _schema, ...openApiSchema } = jsonSchema;
        return [name, openApiSchema as Record<string, unknown>];
      }),
  );
}
