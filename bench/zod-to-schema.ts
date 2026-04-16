/**
 * Minimal zod-to-JSON-schema converter for measuring token overhead.
 * Handles the common zod types used in our tool definitions.
 */
export function zodToJsonSchema(schema: unknown): Record<string, unknown> {
  if (!schema || typeof schema !== "object") {
    return { type: "object", properties: {} };
  }

  const s = schema as Record<string, unknown>;

  // Check for Zod v4 mini objects (used by empty {} schemas)
  if ("def" in s && typeof s.def === "object") {
    return convertZodMini(s.def as Record<string, unknown>);
  }

  // Check for Zod classic objects
  if ("_def" in s && typeof s._def === "object") {
    return convertZodClassic(s._def as Record<string, unknown>);
  }

  return { type: "object", properties: {} };
}

function convertZodClassic(def: Record<string, unknown>): Record<string, unknown> {
  const typeName = def.typeName as string;

  if (typeName === "ZodObject") {
    const shape = def.shape as (() => Record<string, unknown>) | Record<string, unknown>;
    const shapeObj = typeof shape === "function" ? shape() : shape;
    const properties: Record<string, unknown> = {};
    const required: string[] = [];

    for (const [key, value] of Object.entries(shapeObj)) {
      const propDef = (value as Record<string, unknown>)._def as Record<string, unknown> | undefined;
      if (propDef) {
        properties[key] = convertZodClassic(propDef);
        if (propDef.typeName !== "ZodOptional") {
          required.push(key);
        }
      }
    }

    const result: Record<string, unknown> = { type: "object", properties };
    if (required.length > 0) result.required = required;
    return result;
  }

  if (typeName === "ZodString") {
    const result: Record<string, unknown> = { type: "string" };
    if (def.description) result.description = def.description;
    return result;
  }

  if (typeName === "ZodNumber") {
    const result: Record<string, unknown> = { type: "number" };
    if (def.description) result.description = def.description;
    return result;
  }

  if (typeName === "ZodBoolean") {
    const result: Record<string, unknown> = { type: "boolean" };
    if (def.description) result.description = def.description;
    return result;
  }

  if (typeName === "ZodArray") {
    const itemType = def.type as Record<string, unknown>;
    return {
      type: "array",
      items: itemType?._def ? convertZodClassic(itemType._def as Record<string, unknown>) : {},
      ...(def.description ? { description: def.description } : {}),
    };
  }

  if (typeName === "ZodOptional") {
    const innerType = def.innerType as Record<string, unknown>;
    if (innerType?._def) {
      return convertZodClassic(innerType._def as Record<string, unknown>);
    }
    return {};
  }

  return { type: "unknown" };
}

function convertZodMini(def: Record<string, unknown>): Record<string, unknown> {
  // Zod v4 mini objects have a simpler structure
  if (def.type === "object") {
    return { type: "object", properties: {} };
  }
  return { type: "object", properties: {} };
}
