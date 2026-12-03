import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { INestApplication } from "@nestjs/common";
import type { OpenAPIObject } from "@nestjs/swagger";

export function createOpenApiDocument(_app: INestApplication): OpenAPIObject {
  const documentPath = resolve(__dirname, "../../../docs/openapi.json");
  return JSON.parse(readFileSync(documentPath, "utf8")) as OpenAPIObject;
}
