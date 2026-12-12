function parseOrThrow(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const message = result.error.issues.map((i) => i.message).join('; ');
    const err = new Error(message || 'Validation failed');
    err.status = 400;
    throw err;
  }
  return result.data;
}

module.exports = { parseOrThrow };
