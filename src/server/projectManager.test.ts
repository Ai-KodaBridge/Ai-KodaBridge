import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultProjectMap,
  createNewProjectInMap,
  deleteProjectFromMap,
  getActiveProject,
  getProjectSummaries,
} from './projectManager.ts';

test('createDefaultProjectMap seeds isolated starter-app and weather-api projects', () => {
  const { projects, activeProjectId } = createDefaultProjectMap();
  assert.equal(activeProjectId, 'starter-app');
  assert.equal(projects.size, 2);

  const starter = projects.get('starter-app')!;
  const weather = projects.get('weather-api')!;

  assert.equal(starter.filePaths.includes('src/utils/math.ts'), true);
  assert.equal(starter.filePaths.includes('src/routes/forecast.ts'), false);
  assert.equal(weather.filePaths.includes('src/routes/forecast.ts'), true);
  assert.equal(weather.filePaths.includes('src/utils/math.ts'), false);
});

test('creating and switching projects keeps files strictly isolated per project', () => {
  const { projects, activeProjectId } = createDefaultProjectMap();
  const created = createNewProjectInMap(projects, 'Mobile Shop', 'api');
  assert.equal(projects.size, 3);
  assert.equal(created.filePaths.includes('src/routes/health.ts'), true);
  assert.equal(getActiveProject(projects, activeProjectId).id, 'starter-app');

  const summaries = getProjectSummaries(projects);
  assert.equal(summaries.length, 3);
  const starterSummary = summaries.find((s) => s.id === 'starter-app')!;
  const weatherSummary = summaries.find((s) => s.id === 'weather-api')!;
  const mobileSummary = summaries.find((s) => s.name === 'Mobile Shop')!;

  assert.equal(starterSummary.filePaths.includes('src/utils/math.ts'), true);
  assert.equal(starterSummary.filePaths.includes('src/routes/forecast.ts'), false);
  assert.equal(weatherSummary.filePaths.includes('src/routes/forecast.ts'), true);
  assert.equal(weatherSummary.filePaths.includes('src/utils/math.ts'), false);
  assert.equal(mobileSummary.filePaths.includes('src/routes/health.ts'), true);

  const { nextActiveProjectId } = deleteProjectFromMap(projects, created.id, created.id);
  assert.equal(projects.size, 2);
  assert.equal(nextActiveProjectId, 'starter-app');
});

test('deleteProjectFromMap blocks deleting the last remaining project', () => {
  const { projects } = createDefaultProjectMap();
  deleteProjectFromMap(projects, 'starter-app', 'weather-api');
  assert.throws(() => deleteProjectFromMap(projects, 'starter-app', 'starter-app'));
});
