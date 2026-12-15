import React from 'react';
import ReactDOM from 'react-dom/client';

import {followFileDrops} from '@/ipc/file-drop';
import {loadDefaultTemplates} from '@/store/default-templates';
import {loadDestination} from '@/store/folder-moves';
import {loadFolderTemplates} from '@/store/folder-templates';
import {followPlanning} from '@/store/live-plan';
import {followLookups, loadLookupsSetting} from '@/store/lookups';
import {loadPresets} from '@/store/presets';
import {addPaths, loadHistory} from '@/store/session-actions';
import {useSession} from '@/store/session-store';
import {checkForUpdate} from '@/store/updates';
import '@/styles/main.css';

import {App} from './app';
import {AppProviders} from './app-providers';

document.documentElement.dataset.platform = navigator.userAgent.includes('Mac')
  ? 'macos'
  : 'windows';

followPlanning();
followLookups();
followFileDrops({
  onDraggingOverChange: useSession.getState().setDraggingOver,
  onDrop: paths => void addPaths(paths),
});
void loadHistory();
void loadLookupsSetting();
void loadDefaultTemplates();
void loadFolderTemplates();
void loadDestination();
void loadPresets();
void checkForUpdate();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </React.StrictMode>
);
