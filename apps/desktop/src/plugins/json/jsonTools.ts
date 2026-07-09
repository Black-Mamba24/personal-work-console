export type JsonTransformResult =
  | { ok: true; output: string }
  | { ok: false; output: null; error: string };

function buildJsonError(error: unknown): JsonTransformResult {
  return {
    ok: false,
    output: null,
    error: `JSON 解析失败: ${(error as Error).message}`,
  };
}

export function formatJson(input: string): JsonTransformResult {
  try {
    return {
      ok: true,
      output: JSON.stringify(JSON.parse(input), null, 2),
    };
  } catch (error) {
    return buildJsonError(error);
  }
}

export function compressJson(input: string): JsonTransformResult {
  try {
    return {
      ok: true,
      output: JSON.stringify(JSON.parse(input)),
    };
  } catch (error) {
    return buildJsonError(error);
  }
}
