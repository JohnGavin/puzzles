// Helpers shared by the per-genre puzzle formats. Pure, and free of grid
// coordinates, so the Pearls rules and solver can use it.

export const MAX_SIZE = 64;
export const MAX_SEED = 4294967295;

export function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

export function problem(code, path, message) {
  return { code, path, message };
}

export function checkSize(out, value, key, max = MAX_SIZE) {
  if (!Number.isInteger(value) || value < 1 || value > max) {
    out.push(problem('size', key, `${key} must be an integer from 1 to ${max}`));
    return false;
  }
  return true;
}

export function checkKeys(out, obj, allowed, path) {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      out.push(problem('unknown-key', path ? `${path}.${key}` : key, `unknown key "${key}"`));
    }
  }
  for (const key of allowed) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      out.push(problem('missing-key', path ? `${path}.${key}` : key, `missing key "${key}"`));
    }
  }
}

// The `seed` and `generator_version` fields every genre carries.
export function checkProvenance(out, puzzle) {
  if (Object.prototype.hasOwnProperty.call(puzzle, 'seed')) {
    if (!Number.isInteger(puzzle.seed) || puzzle.seed < 0 || puzzle.seed > MAX_SEED) {
      out.push(problem('seed', 'seed', `seed must be an integer from 0 to ${MAX_SEED}`));
    }
  }
  if (Object.prototype.hasOwnProperty.call(puzzle, 'generator_version')) {
    if (typeof puzzle.generator_version !== 'string' || puzzle.generator_version === '') {
      out.push(problem('generator_version', 'generator_version', 'generator_version must be a non-empty string'));
    }
  }
}

// Returns {puzzle, problems} for JSON text and a genre's validate function.
export function parseWith(validate, text) {
  if (typeof text !== 'string') {
    return { puzzle: null, problems: [problem('json', '', 'input must be a string')] };
  }
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { puzzle: null, problems: [problem('json', '', `not valid JSON: ${err.message}`)] };
  }
  const problems = validate(data);
  if (problems.length > 0) return { puzzle: null, problems };
  return { puzzle: data, problems };
}
