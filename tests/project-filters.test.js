import test from 'node:test';
import assert from 'node:assert/strict';
import { statusFilters, sortOptions, projectStatus, filterProjects, nameFromIdea } from '../frontend/project-filters.js';

const sampleProjects = [
  { id: '1', name: 'Recipe box', idea: 'Save recipes', stage: 'Verified', pinned: true, updatedAt: 100 },
  { id: '2', name: 'Team planner', idea: 'Coordinate work', stage: 'Building', pinned: false, updatedAt: 300 },
  { id: '3', name: 'Garden notes', idea: 'Watering tracker', stage: 'Idea', pinned: false, updatedAt: 500 },
  { id: '4', name: 'Reading shelf', idea: 'Track books', stage: 'Spec', pinned: false, updatedAt: 400 },
  { id: '5', name: 'Old prototype', idea: 'Archived experiment', stage: 'Building', archived: true, updatedAt: 600 }
];

test('status filters and sort options use lowercase labels', () => {
  assert.deepEqual(statusFilters, ['', 'live', 'building', 'draft', 'pinned']);
  assert.deepEqual(sortOptions, [['latest', 'latest updated'], ['name', 'name a-z']]);
  assert.equal(projectStatus(sampleProjects[0]), 'live');
  assert.equal(projectStatus(sampleProjects[1]), 'building');
  assert.equal(projectStatus(sampleProjects[2]), 'draft');
  assert.equal(projectStatus(sampleProjects[3]), 'draft');
});

test('drafts are hidden under all and shown only under draft pill', () => {
  const all = filterProjects(sampleProjects, { status: '' });
  assert.deepEqual(all.map(p => p.id), ['1', '2']);

  const drafts = filterProjects(sampleProjects, { status: 'draft' });
  assert.deepEqual(drafts.map(p => p.id), ['3', '4']);

  const pinned = filterProjects(sampleProjects, { status: 'pinned' });
  assert.deepEqual(pinned.map(p => p.id), ['1']);

  const archived = filterProjects(sampleProjects, { showArchived: true });
  assert.deepEqual(archived.map(p => p.id), ['5']);
});

test('sorting keeps pinned projects first and supports name a-z', () => {
  const extra = [
    ...sampleProjects,
    { id: '6', name: 'Alpha build', idea: 'First alphabetically', stage: 'Building', pinned: false, updatedAt: 200 }
  ];
  const byName = filterProjects(extra, { status: '', sort: 'name' });
  assert.deepEqual(byName.map(p => p.id), ['1', '6', '2']);
});

test('nameFromIdea extracts a clean short title', () => {
  assert.equal(nameFromIdea('Build a weekend meal planner for two'), 'A weekend meal planner for');
  assert.equal(nameFromIdea(''), 'New project');
});
