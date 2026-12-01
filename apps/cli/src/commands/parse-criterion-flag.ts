const keptPattern = /^\[(?<id>[^\]\s]+)\]\s+(?<rest>\S.*)$/u;
const checkPattern = /^\{check:\s*(?<check>[^}]*\S)\s*\}\s+/u;
const tagPattern = /^#(?<tag>[a-z][a-z0-9-]*)\s+/u;

interface CriterionDraftFlag {
  text: string;
  tags?: string[];
  check?: string;
}

interface CriterionFlag extends CriterionDraftFlag {
  id?: string;
}

// One `--acceptance` value. `{check: ci / vm-boot} #prod #slow text` names the CI check that
// proves the line and tags it with prod and slow. Each part is optional, in that order.
export function parseCriterionDraft(entry: string): CriterionDraftFlag {
  const check = checkPattern.exec(entry);
  const rest = check === null ? entry : entry.slice(check[0].length);
  const tagged = parseCriterionTags(rest);

  return check?.groups?.['check'] === undefined
    ? tagged
    : { ...tagged, check: check.groups['check'] };
}

// One `--acceptance` value of `item edit`. `[c-3] text` keeps the criterion c-3, with its
// evidence, and gives it the text. Any other value is a new criterion. The check and the leading
// `#tag` words after the id set those of the line; a line with none keeps the ones it has.
export function parseCriterionFlag(entry: string): CriterionFlag {
  const groups = keptPattern.exec(entry)?.groups;

  if (groups?.['id'] === undefined || groups['rest'] === undefined) {
    return parseCriterionDraft(entry);
  }

  return { id: groups['id'], ...parseCriterionDraft(groups['rest']) };
}

// a value with no leading tag has none
function parseCriterionTags(entry: string): { text: string; tags?: string[] } {
  const tags: string[] = [];
  let text = entry;
  let match = tagPattern.exec(text);

  while (match?.groups?.['tag'] !== undefined) {
    tags.push(match.groups['tag']);

    text = text.slice(match[0].length);
    match = tagPattern.exec(text);
  }

  return tags.length === 0 ? { text: entry } : { text, tags };
}
