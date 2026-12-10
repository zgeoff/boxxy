import { expect, test } from 'bun:test';
import { pickPluginSettings } from './pick-plugin-settings.ts';

test.each([
  {
    name: 'the settings of the named plug-in',
    settings: { writing: { tone: 'plain' }, review: { strict: true } },
    plugin: 'writing',
    picked: { tone: 'plain' },
  },
  { name: 'null for a plug-in with no settings', settings: {}, plugin: 'writing', picked: null },
  {
    name: 'null for a plug-in whose settings parsed to null',
    settings: { writing: null },
    plugin: 'writing',
    picked: null,
  },
  {
    name: 'null for a name the object inherits',
    settings: {},
    plugin: 'toString',
    picked: null,
  },
])('it picks $name', (row) => {
  expect(pickPluginSettings(row.settings, row.plugin)).toStrictEqual(row.picked);
});
