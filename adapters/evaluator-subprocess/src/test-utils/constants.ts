// The flow of the refresh benchmark, for the note deployment: it starts twenty drafts in turn, and
// ends once the history holds each one's result.
export const refreshFlow =
  "async (item, steps) => { for (let draft = 1; draft <= 20; draft += 1) { await steps.draft.start('draft/' + draft, { brief: item.fields.brief }); } return kit.end('drafted'); }";
