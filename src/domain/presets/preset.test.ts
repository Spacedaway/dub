import {describe, expect, it} from 'vitest';

import {presetJson, readPreset} from '@/domain/presets/preset';
import {
  builtInDefaultTemplates,
  templateSources,
} from '@/domain/suggestions/default-templates';
import {parseFolderTemplates} from '@/domain/suggestions/folder-templates';

const versionOne = {
  format: 'dub-preset',
  version: 1,
  name: 'Anime',
  defaultTemplates: templateSources(builtInDefaultTemplates),
  template: {source: '<Name> - <Episode:00>', enabled: true},
  textSteps: [],
};

describe('presets', () => {
  it('reads a version 1 preset without touching the folder templates', () => {
    const result = readPreset(versionOne);
    expect(result.kind).toBe('read');
    if (result.kind === 'read')
      expect(result.preset.folderTemplates).toBeNull();
  });

  it('keeps folder templates through saving and reading', () => {
    const folderTemplates = parseFolderTemplates({
      tvEpisode: 'TV/<Name>/Season <Season:00>',
      datedEpisode: '<Name>',
      numberedEpisode: 'Anime/<Name>',
      film: 'Films/<Name> (<Year>)',
      generic: '',
    });
    const saved = readPreset({...versionOne, version: 2});
    if (saved.kind !== 'read' || folderTemplates === null)
      throw new Error('The fixture should read');

    const reread = readPreset(presetJson({...saved.preset, folderTemplates}));
    expect(reread.kind === 'read' && reread.preset.folderTemplates).toEqual(
      folderTemplates
    );
  });

  it('refuses a preset from a newer Dub', () => {
    expect(readPreset({...versionOne, version: 3})).toEqual({
      kind: 'invalid',
      reason: 'This preset needs a newer version of Dub.',
    });
  });
});
